import * as SQLite from 'expo-sqlite';
import type { DatabaseAdapter, SQLBindValue } from './adapter';
import { SerializedDatabaseAdapter } from './serializedAdapter';
import { runMigrations } from './migrations/runner';

const DB_NAME = 'recall_pkm.db';

class ExpoSQLiteAdapter extends SerializedDatabaseAdapter {
  constructor(db: SQLite.SQLiteDatabase) {
    super({
      execAsync: (sql: string) => db.execAsync(sql),
      runAsync: (sql: string, params: SQLBindValue[] = []) => db.runAsync(sql, params),
      getFirstAsync: async <T>(sql: string, params: SQLBindValue[] = []) =>
        ((await db.getFirstAsync<T>(sql, params)) ?? null),
      getAllAsync: async <T>(sql: string, params: SQLBindValue[] = []) =>
        await db.getAllAsync<T>(sql, params),
      closeAsync: () => db.closeAsync(),
    });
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
