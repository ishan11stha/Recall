import type { DatabaseAdapter, SQLBindValue, SQLRunResult } from './adapter';

/**
 * The low-level driver a concrete adapter wraps (e.g. expo-sqlite's
 * SQLiteDatabase). It executes statements directly on the connection with no
 * concurrency control of its own.
 */
export interface RawDriver {
  execAsync(sql: string): Promise<void>;
  runAsync(sql: string, params?: SQLBindValue[]): Promise<SQLRunResult>;
  getFirstAsync<T = Record<string, unknown>>(
    sql: string,
    params?: SQLBindValue[]
  ): Promise<T | null>;
  getAllAsync<T = Record<string, unknown>>(sql: string, params?: SQLBindValue[]): Promise<T[]>;
  closeAsync(): Promise<void>;
}

/**
 * Base class that serializes every database operation onto a single connection.
 *
 * SQLite connections execute one statement at a time, but concurrent async
 * callers can otherwise interleave statements: without serialization, a query
 * issued while another caller's transaction is open runs *inside* that
 * transaction and can be committed or rolled back with it. This class routes
 * all reads, writes, and top-level transactions through one promise queue so
 * an operation issued during a transaction runs only after it completes.
 *
 * Transactions are reentrant: nested `withTransactionAsync` calls made inside
 * the transaction body run on the same queue turn and become SAVEPOINTs, so a
 * nested failure rolls back only its own work.
 */
export abstract class SerializedDatabaseAdapter implements DatabaseAdapter {
  private readonly driver: RawDriver;
  private queueTail: Promise<unknown> = Promise.resolve();
  private txDepth = 0;

  protected constructor(driver: RawDriver) {
    this.driver = driver;
  }

  /** Runs `op` exclusively. Outside a transaction it joins the queue; inside
   *  the current transaction it runs immediately (savepoints handle nesting). */
  private runExclusive<T>(op: () => Promise<T>): Promise<T> {
    if (this.txDepth > 0) {
      return op();
    }
    const result = this.queueTail.then(op, op);
    // Keep the queue alive after failures; callers still get the rejection.
    this.queueTail = result.then(
      () => undefined,
      () => undefined
    );
    return result;
  }

  async execAsync(sql: string): Promise<void> {
    return this.runExclusive(() => this.driver.execAsync(sql));
  }

  async runAsync(sql: string, params: SQLBindValue[] = []): Promise<SQLRunResult> {
    return this.runExclusive(() => this.driver.runAsync(sql, params));
  }

  async getFirstAsync<T = Record<string, unknown>>(
    sql: string,
    params: SQLBindValue[] = []
  ): Promise<T | null> {
    return this.runExclusive(() => this.driver.getFirstAsync<T>(sql, params));
  }

  async getAllAsync<T = Record<string, unknown>>(
    sql: string,
    params: SQLBindValue[] = []
  ): Promise<T[]> {
    return this.runExclusive(() => this.driver.getAllAsync<T>(sql, params));
  }

  async withTransactionAsync<T>(fn: () => Promise<T>): Promise<T> {
    // Reentrant: we already own the queue turn, so become a savepoint.
    if (this.txDepth > 0) {
      const savepoint = `sp_${this.txDepth + 1}`;
      this.txDepth += 1;
      let created = false;
      try {
        await this.driver.execAsync(`SAVEPOINT ${savepoint};`);
        created = true;
        const result = await fn();
        await this.driver.execAsync(`RELEASE SAVEPOINT ${savepoint};`);
        return result;
      } catch (error) {
        if (created) {
          await this.driver
            .execAsync(`ROLLBACK TO SAVEPOINT ${savepoint}; RELEASE SAVEPOINT ${savepoint};`)
            .catch(() => {});
        }
        throw error;
      } finally {
        this.txDepth -= 1;
      }
    }

    return this.runExclusive(async () => {
      this.txDepth = 1;
      let began = false;
      try {
        await this.driver.execAsync('BEGIN IMMEDIATE;');
        began = true;
        const result = await fn();
        await this.driver.execAsync('COMMIT;');
        return result;
      } catch (error) {
        if (began) {
          await this.driver.execAsync('ROLLBACK;').catch(() => {});
        }
        throw error;
      } finally {
        this.txDepth = 0;
      }
    });
  }

  async closeAsync(): Promise<void> {
    await this.driver.closeAsync();
  }
}
