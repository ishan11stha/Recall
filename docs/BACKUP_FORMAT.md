# RECALL — Versioned Backup & Restoration Format (v1)

## Archive Structure

A RECALL full backup is a DEFLATE-compressed `.zip` archive (`recall-backup-YYYY-MM-DD.zip`) containing:

```text
recall-backup-YYYY-MM-DD.zip
├── manifest.json          # Backup format version, schema version, timestamp, record counts
├── database.json          # Full relational export + attachmentFiles map
└── attachments/
    ├── <uuid>.pdf         # Copied persistent attachment files
    └── <uuid>.jpg
```

## Preserved Data

All relational tables and media assets are preserved:
- `collections`
- `notes` (including Pinned and Recently Deleted states)
- `note_templates`
- `tags` and `note_tags`
- `note_links` (including typed relationships)
- `note_revisions`
- `attachments` and `attachment_notes` (plus binary files in `attachments/`)
- `flashcards`, `review_states` (FSRS stability/difficulty/due dates), and `review_logs`
- `settings`

## Hardened Restoration Process

1. Prompt the user with a destructive-overwrite confirmation dialog before reading or wiping local data.
2. Validate `manifest.app === "RECALL"`, `manifest.backupFormatVersion === 1`, `tables` structure, and `manifest.schemaVersion <= currentSchemaVersion`.
3. Validate every column identifier against `/^[a-z_][a-z0-9_]*$/` before SQL insertion.
4. Sanitize all attachment archive filenames to prevent path traversal, extract into `recall_attachments/`, and remap each attachment's `local_uri`.
5. Within a single SQLite transaction, clear existing tables (plus transient `sync_outbox`, `deletion_tombstones`, and `recent_searches`) and insert restored rows in parent-first dependency order.
6. Re-enable `PRAGMA foreign_keys = ON`, rebuild `notes_fts` and `attachments_fts`, and verify both `PRAGMA integrity_check` and `PRAGMA foreign_key_check`.

## Testing Restoration on a Fresh Install

1. Open **Notes → Settings (gear icon) → Export Full Backup (.zip)** and save the archive.
2. Reinstall RECALL (or install on another Android device).
3. Open **Notes → Settings → Restore from Backup (.zip)**, confirm, and pick the `.zip` archive.
4. Verify all notes, Mind Map links, flashcards, due dates, attachments, and FTS5 search results are restored.
