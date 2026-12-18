import { createClient } from '@libsql/client/web';

const statementKey = Symbol('libsql statement');

export function hostedDatabaseClient(env) {
  const url = new URL(env.TURSO_DATABASE_URL);
  if (!['libsql:', 'https:'].includes(url.protocol) || !url.hostname || url.username ||
      url.password || url.search || url.hash || !env.TURSO_AUTH_TOKEN?.trim()) {
    throw new Error('Set a TLS Turso database URL and TURSO_AUTH_TOKEN.');
  }
  return createClient({ url: url.href, authToken: env.TURSO_AUTH_TOKEN.trim() });
}

function changes(result) {
  return { meta: { changes: result.rowsAffected } };
}

// Match the database operations shared by local SQLite and the clubhouse API.
export function asClubhouseDatabase(client) {
  return {
    prepare(sql) {
      return {
        bind(...args) {
          const statement = { sql, args };
          return {
            [statementKey]: statement,
            first: async () => (await client.execute(statement)).rows[0] ?? null,
            all: async () => ({ results: (await client.execute(statement)).rows }),
            run: async () => changes(await client.execute(statement)),
          };
        },
      };
    },
    async batch(statements) {
      const results = await client.batch(statements.map((statement) => statement[statementKey]), 'write');
      return results.map(changes);
    },
  };
}
