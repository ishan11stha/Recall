import { createTestDb, type NodeSQLiteAdapter } from '../helpers/nodeSqliteAdapter';
import {
  countAllNotes,
  createCollection,
  deleteCollectionSafely,
  listCollections,
} from '../../src/database/repositories/collectionsRepo';
import { createNote, listNotes } from '../../src/database/repositories/notesRepo';

describe('collections (folders)', () => {
  let db: NodeSQLiteAdapter;

  beforeEach(async () => {
    db = await createTestDb();
  });

  it('creates folders and reports note counts, All included', async () => {
    const folder = await createCollection(db, { name: 'Work' });
    expect(folder.name).toBe('Work');

    await createNote(db, { title: 'In folder', collectionId: folder.id });
    await createNote(db, { title: 'Unfiled' });

    const collections = await listCollections(db);
    expect(collections).toHaveLength(1);
    expect(collections[0].noteCount).toBe(1);

    expect(await countAllNotes(db)).toBe(2);
  });

  it('filters notes by folder', async () => {
    const folder = await createCollection(db, { name: 'Ideas' });
    await createNote(db, { title: 'A', collectionId: folder.id });
    await createNote(db, { title: 'B' });

    const inFolder = await listNotes(db, { collectionId: folder.id });
    expect(inFolder.map((n) => n.title)).toEqual(['A']);
  });

  it('safe-deleting a folder keeps its notes (moves them to inbox), never deletes data', async () => {
    const folder = await createCollection(db, { name: 'Temp' });
    const note = await createNote(db, { title: 'Survivor', collectionId: folder.id });

    await deleteCollectionSafely(db, folder.id);

    const collections = await listCollections(db);
    expect(collections).toHaveLength(0);

    const all = await listNotes(db, {});
    expect(all.map((n) => n.id)).toContain(note.id);
    const survivor = all.find((n) => n.id === note.id);
    expect(survivor?.isInbox).toBe(true);
  });
});
