# RECALL — Architecture Documentation

RECALL is an **Android-only** (`platforms: ["android"]`), offline-first Expo/React Native application centered on three minimalist tabs: **Notes**, **Mind Map**, and **Review**.

## Folder Structure

```text
app/                              # Expo Router screens (presentation & navigation only)
  _layout.tsx                     # Root font loader, splash screen, DB init & starter workspace
  (tabs)/
    _layout.tsx                   # 3-tab bottom bar (Notes, Mind Map, Review + due badge)
    index.tsx                     # Notes list, FTS5 search, #tag & Tasks filters, slide-to-delete
    mindmap.tsx                   # Mind Map tab (Orbit | Field switcher + #tag filter)
    review.tsx                    # Review hero, daily progress bar, flashcard list
  notes/[id].tsx                  # Unified live note editor (/notes/new draft or existing note)
  flashcards/
    session.tsx                   # FSRS-5 spaced repetition study session
    edit/[id].tsx                 # Single card & From Paragraph cloze builder

src/
  components/
    editor/
      blockLineCodec.ts           # Pure Markdown line parser, serializer, & formatting codec
      LiveBlockEditor.tsx         # Unified live block editor (stable TextInput keys)
      MarkdownRenderer.tsx        # Inline rich token renderer ([[wikilinks]], links, #tags)
      MarkdownToolbar.tsx         # Compact scrollable formatting & color toolbar
    ui/                           # AppText, Button, Primitives, SwipeToDeleteRow, ErrorBoundary
  database/
    adapter.ts                    # DatabaseAdapter interface (decouples SQLite runtime)
    client.ts                     # ExpoSQLiteAdapter (WAL mode, FK enforcement, serialized tx queue)
    migrations/
      001_initial_schema.ts       # Core relational schema + FTS5 virtual tables & triggers
      002_performance_indexes.ts  # Narrowed FTS update trigger + composite performance indexes
      runner.ts                   # Idempotent migration runner, FTS rebuild & integrity check
    repositories/                 # Pure data-access layer (zero raw SQL in UI screens)
      notesRepo.ts                # Notes CRUD, FTS ID batch lookup, revisions, Trash purge
      linksRepo.ts                # Note links, Orbit connections + excerpts/due counts, Field graph
      flashcardsRepo.ts           # Flashcards CRUD, batch insert, due/daily counts, FSRS review logs
      tagsRepo.ts                 # Tags & note_tags synchronization
      attachmentsRepo.ts          # Attachment metadata & note linking
      settingsRepo.ts             # Key-value settings persistence
      syncHelpers.ts              # Bounded sync_outbox & deletion_tombstones helpers
  features/
    connections/                  # OrbitalMindMap, FieldConstellationView, MindMapModals
    flashcards/                   # clozeGenerator, ParagraphClozeBuilder
    notes/                        # SettingsModal (Appearance, Text Size, Backup, Trash),
                                  # NoteSnapshot (share as picture), markdownParser,
                                  # noteMediaActions, NoteAttachmentsAndBacklinks
  services/
    backup/backupService.ts       # Hardened v1 ZIP backup/restore + Markdown export
    files/attachmentStorage.ts    # Persistent attachment storage (50 MB cap) + native sharing
    onboarding/starterWorkspace.ts# First-launch 3-note + 2-card starter workspace seeder
    scheduler/fsrsScheduler.ts    # FSRS-5 (ts-fsrs) spaced repetition scheduler
    search/searchService.ts       # SQLite FTS5 + escaped tag search provider
  stores/useAppStore.ts           # Lightweight Zustand store (ready, settings, dataVersion, undo)
  theme/                          # WCAG-AA light/dark tokens, CONTENT_MAX_WIDTH, ThemeProvider
  types/models.ts                 # Strict TypeScript domain models
  utils/id.ts                     # UUID v4, relative dates, word count, safe URL & FTS sanitizers
```

## Database & Reliability Design

- **Primary source of truth:** Local SQLite (`recall_pkm.db`) with `PRAGMA journal_mode = WAL` and `PRAGMA foreign_keys = ON`.
- **Concurrency safety:** `ExpoSQLiteAdapter` serializes top-level `withTransactionAsync` calls with an async queue and uses `SAVEPOINT` for nested transactions.
- **Full-Text Search:** `notes_fts` and `attachments_fts` (`tokenize = 'unicode61'`) stay synced via triggers; Migration v2 narrows `notes_fts_after_update` to `OF title, content, deleted_at` so opening a note never triggers redundant FTS re-indexing.
- **Safe Deletions:** Notes and flashcards use soft deletion (`deleted_at`), supporting instant 5-second Undo toasts plus full **Recently Deleted** recovery or permanent purge inside **Settings**.
- **Bounded Outbox:** `sync_outbox` is capped to the latest 200 entries so frequent autosaves never bloat local storage.

## Testability

`src/database/adapter.ts` abstracts SQLite calls behind `DatabaseAdapter`. In Jest, `tests/helpers/nodeSqliteAdapter.ts` runs on Node's built-in `node:sqlite`, exercising real SQLite foreign keys, triggers, FTS5 search, migrations (v1 + v2), FSRS scheduling, block-editor line parsing, cloze generation, and full ZIP backup/restore without requiring an Android emulator.
