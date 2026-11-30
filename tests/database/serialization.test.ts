import type { SQLBindValue } from '../../src/database/adapter';
import { createTestDb, type NodeSQLiteAdapter } from '../helpers/nodeSqliteAdapter';

const INSERT_NOTE = (title: string): [string, SQLBindValue[]] => [
  'INSERT INTO notes (id, title, content, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
  [`n_${title}`, title, '', new Date().toISOString(), new Date().toISOString()],
];

const countNotes = async (db: NodeSQLiteAdapter): Promise<number> => {
  const row = await db.getFirstAsync<{ c: number }>('SELECT COUNT(*) AS c FROM notes');
  return row?.c ?? 0;
};

function gate(): [Promise<void>, () => void] {
  let release!: () => void;
  const promise = new Promise<void>((resolve) => {
    release = resolve;
  });
  return [promise, release];
}

describe('database serialization', () => {
  let db: NodeSQLiteAdapter;

  beforeEach(async () => {
    db = await createTestDb();
  });

  it('runs a query issued during an open transaction only after it completes', async () => {
    const [opened, open] = gate();
    const events: string[] = [];

    const tx = db.withTransactionAsync(async () => {
      await opened;
      events.push('tx-write');
    });

    // Issued while the transaction is still open: must queue behind it.
    const read = db.getAllAsync('SELECT id FROM notes').then(() => {
      events.push('read');
    });

    open();
    await Promise.all([tx, read]);
    expect(events).toEqual(['tx-write', 'read']);
  });

  it('a write issued during a failing transaction survives the rollback', async () => {
    await db.runAsync(...INSERT_NOTE('before'));
    const [opened, open] = gate();

    const failingTx = db.withTransactionAsync(async () => {
      await opened;
      await db.runAsync(
        'INSERT INTO notes (id, title, content, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
        ['n_tx', 'tx', '', '2026-01-01', '2026-01-01']
      );
      throw new Error('boom');
    });

    // Concurrent write: must run after the rollback, so it must persist.
    const concurrentWrite = db.runAsync(...INSERT_NOTE('concurrent'));

    open();
    await expect(failingTx).rejects.toThrow('boom');
    await concurrentWrite;

    const titles = (await db.getAllAsync<{ title: string }>('SELECT title FROM notes')).map(
      (r) => r.title
    );
    expect(titles).toEqual(['before', 'concurrent']);
  });

  it('serializes concurrent non-transaction writes without losing any', async () => {
    await Promise.all(
      ['a', 'b', 'c', 'd', 'e'].map((title) => db.runAsync(...INSERT_NOTE(title)))
    );
    expect(await countNotes(db)).toBe(5);
  });

  it('a failed nested transaction rolls back only its own work', async () => {
    await db.withTransactionAsync(async () => {
      await db.runAsync(...INSERT_NOTE('outer'));
      await expect(
        db.withTransactionAsync(async () => {
          await db.runAsync(...INSERT_NOTE('inner'));
          throw new Error('inner-fail');
        })
      ).rejects.toThrow('inner-fail');
    });

    const titles = (await db.getAllAsync<{ title: string }>('SELECT title FROM notes')).map(
      (r) => r.title
    );
    expect(titles).toEqual(['outer']);
  });

  it('keeps the queue healthy after a failed top-level transaction', async () => {
    const failing = db.withTransactionAsync(async () => {
      throw new Error('boom');
    });
    await expect(failing).rejects.toThrow('boom');

    // A subsequent write must still execute and persist.
    await db.runAsync(...INSERT_NOTE('after'));
    expect(await countNotes(db)).toBe(1);
  });
});
