import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { googleAuthSettings } from '../server/google-auth.mjs';
import { hostedDatabaseClient } from '../server/libsql.mjs';
import { migrateClubhouseDatabase } from '../server/migrate-libsql.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const args = process.argv.slice(2);
const managedTurso = args.length === 1 && args[0] === '--managed-turso';
const required = ['BGCS_PUBLIC_ORIGIN', 'TURSO_DATABASE_URL', 'TURSO_AUTH_TOKEN',
  'GOOGLE_OAUTH_CLIENT_ID', 'GOOGLE_OAUTH_CLIENT_SECRET', 'BGCS_ORGANIZER_EMAILS'];
const optional = ['BGCS_EMAIL_DOMAINS', 'GOOGLE_WORKSPACE_DOMAINS'];
const secrets = new Set(['TURSO_AUTH_TOKEN', 'GOOGLE_OAUTH_CLIENT_SECRET', 'BGCS_ORGANIZER_EMAILS']);

function run(program, parameters, input) {
  const result = spawnSync(program, parameters, {
    cwd: root,
    input,
    stdio: [input === undefined ? 'inherit' : 'pipe', 'inherit', 'inherit'],
  });
  if (result.error?.code === 'ENOENT') throw new Error(program + ' is required on PATH.');
  if (result.error || result.status !== 0) throw new Error(program + ' exited before the deployment could continue.');
}

function verify() {
  const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  run(npm, ['run', 'build']);
  run(npm, ['test']);
}

async function deploy() {
  if (args.length === 1 && args[0] === '--check') {
    verify();
    return;
  }
  if (args.length && !managedTurso) throw new Error('Usage: npm run deploy:vercel [-- --check | --managed-turso]');
  if (!existsSync(new URL('../.vercel/project.json', import.meta.url))) {
    throw new Error('Link this directory to the intended Vercel project with vercel link first.');
  }

  const envPath = fileURLToPath(new URL('../.env.vercel', import.meta.url));
  if (existsSync(envPath)) process.loadEnvFile(envPath);
  const runtimeKeys = managedTurso ? required.filter((key) => !key.startsWith('TURSO_')) : required;
  const missing = runtimeKeys.filter((key) => !process.env[key]?.trim());
  if (missing.length) throw new Error('Missing deployment variables: ' + missing.join(', '));

  const settings = googleAuthSettings(process.env);
  if (!settings.configured) throw new Error('Set a valid HTTPS origin, Google Web OAuth client and Workspace domains.');
  if (!settings.organizers.length || settings.organizers.some((email) => !/^[^@\s]+@[^@\s]+$/u.test(email) ||
      !settings.emailDomains.includes(email.split('@')[1]))) throw new Error('Organizer emails must use an allowed campus domain.');

  const runtime = Object.fromEntries([...runtimeKeys, ...optional].map((key) => [key, process.env[key]?.trim()]));
  runtime.BGCS_EMAIL_DOMAINS = settings.emailDomains.join(',');
  runtime.GOOGLE_WORKSPACE_DOMAINS = settings.workspaceDomains.join(',');
  for (const value of Object.values(runtime)) {
    if (/[\r\n]/u.test(value)) throw new Error('Deployment variables must each fit on one line.');
  }

  const vercel = process.platform === 'win32' ? 'vercel.cmd' : 'vercel';
  run(vercel, ['--version']);
  verify();
  if (!managedTurso) {
    const db = hostedDatabaseClient(process.env);
    try {
      const applied = await migrateClubhouseDatabase(db);
      console.log(applied.length ? 'Applied database migrations: ' + applied.join(', ') : 'Database schema is current.');
    } finally {
      db.close();
    }
  }

  for (const [key, value] of Object.entries(runtime)) {
    run(vercel, ['env', 'add', key, 'production', '--force', '--yes', '--type', secrets.has(key) ? 'secret' : 'config'], value + '\n');
  }
  const buildFlags = managedTurso ? ['--build-env', 'BGCS_MIGRATE_ON_BUILD=1'] : [];
  run(vercel, ['deploy', '--prod', '--yes', ...buildFlags]);

  const origin = settings.origin;
  try {
    const [profile, events] = await Promise.all(['/api/profile', '/api/events'].map(async (path) => {
      const response = await fetch(origin + path, { signal: AbortSignal.timeout(10000), redirect: 'error' });
      if (!response.ok) throw new Error('Unexpected status on ' + path);
      return response.json();
    }));
    if (!profile.requiresSignIn || !profile.auth?.configured || !Array.isArray(events.events)) {
      throw new Error('Production API response did not confirm guest access and Google sign-in configuration.');
    }
    console.log('Production API verified at ' + origin);
  } catch (error) {
    throw new Error('Vercel deployed the project, but verification at ' + origin + ' failed. Check the domain assignment and deployment protection.');
  }
}

try {
  await deploy();
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
