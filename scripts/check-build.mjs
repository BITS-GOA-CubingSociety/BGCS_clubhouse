import { readFile, readdir } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';

const root = new URL('../', import.meta.url);
const files = ['public/', 'api/', 'server/', 'scripts/'];
for (const directory of files) {
  const names = await readdir(new URL(directory, root));
  for (const name of names.filter((file) => /\.m?js$/u.test(file))) {
    const result = spawnSync(process.execPath, ['--check', new URL(directory + name, root).pathname], { stdio: 'inherit' });
    if (result.status !== 0) process.exit(result.status ?? 1);
  }
}
const html = await readFile(new URL('public/index.html', root), 'utf8');
const includes = html.matchAll(/\b(?:src|href)="\/([^"#?]+)"/gu);
await Promise.all([...includes].map(([, path]) => readFile(new URL('public/' + path, root))));
console.log('Vercel entry point, JavaScript, and page assets checked.');

if (process.env.BGCS_MIGRATE_ON_BUILD === '1') {
  const { hostedDatabaseClient } = await import('../server/libsql.mjs');
  const { migrateClubhouseDatabase } = await import('../server/migrate-libsql.mjs');
  const db = hostedDatabaseClient(process.env);
  try {
    const applied = await migrateClubhouseDatabase(db);
    console.log(applied.length ? 'Applied database migrations: ' + applied.join(', ') : 'Database schema is current.');
  } finally {
    db.close();
  }
}
