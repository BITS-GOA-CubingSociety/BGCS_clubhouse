import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

const directory = new URL("../drizzle/", import.meta.url);

export function openDatabase(path) {
  const db = new DatabaseSync(path);
  db.exec(`PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;
    CREATE TABLE IF NOT EXISTS local_migrations (filename TEXT PRIMARY KEY)`);

  for (const filename of readdirSync(directory).filter((name) => name.endsWith(".sql")).sort()) {
    db.exec("BEGIN IMMEDIATE");
    try {
      if (!db.prepare("SELECT 1 FROM local_migrations WHERE filename = ?").get(filename)) {
        db.exec(readFileSync(new URL(filename, directory), "utf8"));
        db.prepare("INSERT INTO local_migrations (filename) VALUES (?)").run(filename);
      }
      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      db.close();
      throw error;
    }
  }

  // Match the subset of D1 used by the application so preview runs the same queries.
  return {
    prepare(sql) {
      const statement = db.prepare(sql);
      return {
        bind(...params) {
          return {
            first: () => statement.get(...params) ?? null,
            all: () => ({ results: statement.all(...params) }),
            run: () => ({ meta: { changes: Number(statement.run(...params).changes) } }),
          };
        },
      };
    },
    batch(statements) {
      db.exec("BEGIN IMMEDIATE");
      try {
        const results = statements.map((statement) => statement.run());
        db.exec("COMMIT");
        return results;
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    },
    close: () => db.close(),
  };
}
