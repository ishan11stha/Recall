import * as SQLite from 'expo-sqlite';
import type { DatabaseAdapter, SQLBindValue, SQLRunResult } from './adapter';
import { runMigrations } from './migrations/runner';

const DB_NAME = 'recall_pkm.db';

class ExpoSQLiteAdapter implements DatabaseAdapter {
  private txDepth = 0;
  private txTail: Promise<void> = Promise.resolve();

  constructor(private readonly db: SQLite.SQLiteDatabase) {}

  async execAsync(sql: string): Promise<void> {
    await this.db.execAsync(sql);
  }

  async runAsync(sql: string, params: SQLBindValue[] = []): Promise<SQLRunResult> {
    const result = await this.db.runAsync(sql, params);
    return {
      changes: result.changes,
      lastInsertRowId: result.lastInsertRowId,
    };
  }

  async getFirstAsync<T = Record<string, unknown>>(
    sql: string,
    params: SQLBindValue[] = []
  ): Promise<T | null> {
    return (await this.db.getFirstAsync<T>(sql, params)) ?? null;
  }

  async getAllAsync<T = Record<string, unknown>>(
    sql: string,
    params: SQLBindValue[] = []
  ): Promise<T[]> {
    return await this.db.getAllAsync<T>(sql, params);
  }

  async withTransactionAsync<T>(fn: () => Promise<T>): Promise<T> {
    // Nested transaction inside an already-running serialized transaction uses SAVEPOINT
    if (this.txDepth > 0) {
      return this.runNestedTransaction(fn);
    }

    // Serialize top-level transactions so concurrent async callers never interleave BEGIN/COMMIT
    const prev = this.txTail;
    let release!: () => void;
    this.txTail = new Promise<void>((resolve) => {
      release = resolve;
    });

    await prev;
    let began = false;
    this.txDepth = 1;
    try {
      await this.db.execAsync('BEGIN IMMEDIATE;');
      began = true;
      const result = await fn();
      await this.db.execAsync('COMMIT;');
      return result;
    } catch (error) {
      if (began) {
        await this.db.execAsync('ROLLBACK;').catch(() => {});
      }
      throw error;
    } finally {
      this.txDepth = 0;
      release();
    }
  }

  private async runNestedTransaction<T>(fn: () => Promise<T>): Promise<T> {
    const savepoint = `sp_${this.txDepth + 1}`;
    this.txDepth += 1;
    let created = false;
    try {
      await this.db.execAsync(`SAVEPOINT ${savepoint};`);
      created = true;
      const result = await fn();
      await this.db.execAsync(`RELEASE SAVEPOINT ${savepoint};`);
      return result;
    } catch (error) {
      if (created) {
        await this.db.execAsync(`ROLLBACK TO SAVEPOINT ${savepoint};`).catch(() => {});
        await this.db.execAsync(`RELEASE SAVEPOINT ${savepoint};`).catch(() => {});
      }
      throw error;
    } finally {
      this.txDepth -= 1;
    }
  }

  async closeAsync(): Promise<void> {
    await this.db.closeAsync();
  }
}

let activeAdapter: DatabaseAdapter | null = null;
let initPromise: Promise<DatabaseAdapter> | null = null;

export async function getDatabase(): Promise<DatabaseAdapter> {
  if (activeAdapter) return activeAdapter;
  if (initPromise) return initPromise;

  initPromise = (async () => {
    const rawDb = await SQLite.openDatabaseAsync(DB_NAME);
    await rawDb.execAsync('PRAGMA journal_mode = WAL;');
    await rawDb.execAsync('PRAGMA foreign_keys = ON;');
    const adapter = new ExpoSQLiteAdapter(rawDb);
    await runMigrations(adapter);
    activeAdapter = adapter;
    return adapter;
  })();

  try {
    return await initPromise;
  } catch (err) {
    initPromise = null;
    throw err;
  }
}

export function setDatabaseAdapterForTesting(adapter: DatabaseAdapter | null): void {
  activeAdapter = adapter;
  initPromise = null;
}
