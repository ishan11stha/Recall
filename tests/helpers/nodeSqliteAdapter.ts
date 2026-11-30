import { DatabaseSync } from 'node:sqlite';
import type { SQLBindValue } from '../../src/database/adapter';
import { SerializedDatabaseAdapter } from '../../src/database/serializedAdapter';
import { runMigrations } from '../../src/database/migrations/runner';

export class NodeSQLiteAdapter extends SerializedDatabaseAdapter {
  private readonly db: DatabaseSync;

  constructor(filename = ':memory:') {
    const raw = new DatabaseSync(filename);
    raw.exec('PRAGMA foreign_keys = ON;');
    const db = raw;
    super({
      execAsync: async (sql: string) => {
        db.exec(sql);
      },
      runAsync: async (sql: string, params: SQLBindValue[] = []) => {
        const res = db.prepare(sql).run(...params);
        return {
          changes: Number(res.changes ?? 0),
          lastInsertRowId: Number(res.lastInsertRowid ?? 0),
        };
      },
      getFirstAsync: async <T>(sql: string, params: SQLBindValue[] = []) =>
        ((db.prepare(sql).get(...params) as T | undefined) ?? null),
      getAllAsync: async <T>(sql: string, params: SQLBindValue[] = []) =>
        db.prepare(sql).all(...params) as T[],
      closeAsync: async () => {
        db.close();
      },
    });
    this.db = raw;
  }

  /** Exposed only for tests that need to inspect the raw connection. */
  get raw(): DatabaseSync {
    return this.db;
  }
}

export async function createTestDb(): Promise<NodeSQLiteAdapter> {
  const db = new NodeSQLiteAdapter(':memory:');
  await runMigrations(db);
  return db;
}
