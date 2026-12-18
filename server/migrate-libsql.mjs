import { readdir, readFile } from 'node:fs/promises';

const directory = new URL('../drizzle/', import.meta.url);

export async function migrateClubhouseDatabase(client) {
  const filenames = (await readdir(directory)).filter((name) => name.endsWith('.sql')).sort();
  const migrations = await Promise.all(filenames.map(async (filename) => ({
    filename,
    sql: (await readFile(new URL(filename, directory), 'utf8'))
      .split(/^--> statement-breakpoint\s*$/mu).map((statement) => statement.trim()).filter(Boolean),
  })));
  await client.execute('CREATE TABLE IF NOT EXISTS bgcs_migrations (filename TEXT PRIMARY KEY)');
  const applied = [];
  for (const { filename, sql } of migrations) {
    const transaction = await client.transaction('write');
    try {
      const existing = await transaction.execute({ sql: 'SELECT 1 FROM bgcs_migrations WHERE filename = ?', args: [filename] });
      if (existing.rows.length === 0) {
        for (const statement of sql) await transaction.execute(statement);
        await transaction.execute({ sql: 'INSERT INTO bgcs_migrations (filename) VALUES (?)', args: [filename] });
        applied.push(filename);
      }
      await transaction.commit();
    } catch (error) {
      await transaction.rollback();
      throw error;
    } finally {
      transaction.close();
    }
  }
  return applied;
}
