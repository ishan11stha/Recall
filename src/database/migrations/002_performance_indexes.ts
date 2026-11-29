import type { Migration } from './001_initial_schema';

/**
 * Migration 002:
 * - Narrow notes_fts_after_update so opening a note (touchNoteAccess) never re-indexes FTS5.
 * - Add composite indexes for hot Notes, Mind Map, Flashcards, and Review queries.
 */
export const MIGRATION_002: Migration = {
  version: 2,
  name: '002_performance_indexes',
  upSql: `
DROP TRIGGER IF EXISTS notes_fts_after_update;

CREATE TRIGGER IF NOT EXISTS notes_fts_after_update AFTER UPDATE OF title, content, deleted_at ON notes BEGIN
  DELETE FROM notes_fts WHERE note_id = old.id;
  INSERT INTO notes_fts(note_id, title, content)
  SELECT new.id, new.title, new.content WHERE new.deleted_at IS NULL;
END;

CREATE INDEX IF NOT EXISTS idx_notes_active_list
  ON notes(deleted_at, is_archived, is_pinned DESC, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_notes_title_nocase
  ON notes(title COLLATE NOCASE);

CREATE INDEX IF NOT EXISTS idx_flashcards_active_list
  ON flashcards(deleted_at, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_review_logs_reviewed_at
  ON review_logs(reviewed_at DESC);
`,
};
