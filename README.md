# RECALL — Offline-First Android Knowledge & Memory App

> *"Don't just collect information. Build knowledge that stays with you."*

**RECALL** is a minimalist, 100% offline, Android-only personal knowledge and active-recall app built with **Expo (SDK 58)**, **React Native**, **TypeScript**, **Expo Router**, **SQLite + FTS5**, and **FSRS-5 spaced repetition**.

No accounts, no trackers, and no cloud lock-in — your notes, mind maps, attachments, and flashcards stay on your device.

---

## Core Experience (3 Focused Tabs)

1. **Notes (`app/(tabs)/index.tsx` & `app/notes/[id].tsx`)**
   - Instant offline SQLite FTS5 search, `#tag` chips, smart **Tasks** filter (with `done/total` checklist progress badges), pinning, and **slide-to-delete** with 5-second Undo.
   - Unified live block editor (no Read/Edit mode toggle) with live checkboxes, headings, bold, italic, underline, strikethrough, highlights, text colors, quotes, responsive inline photos/files (`![[filename]]`), 30-step Undo/Redo, 1-tap Share, and quiet autosave.
   - **Make Card** automatically turns `==highlighted==` lines into fill-in-the-blank flashcards.
   - **Settings sheet:** Appearance (`System` / `Light` / `Dark`), Text Size (`Small` / `Medium` / `Large`), 1-tap full ZIP backup & restore, Markdown export, and **Recently Deleted** recovery.

2. **Mind Map (`app/(tabs)/mindmap.tsx`)**
   - Dual-mode **Orbit** + **Field** constellation built for one-thumb Android ergonomics.
   - **Orbit:** Focused center note with interactive breadcrumb trail, satellite branch indicators, ring pagination, typed relationships (*Related*, *Supports*, *Example*, *Contrasts*, *Part of*), and Tap-to-Peek cards.
   - **Field:** Overall constellation of all your notes with pan & two-finger pinch-to-zoom, `#tag` filtering, and **Memory Pulse** amber halos highlighting topics with due flashcards.

3. **Review (`app/(tabs)/review.tsx` & `app/flashcards/`)**
   - Powered by **FSRS-5 (`ts-fsrs`)** spaced repetition scheduling with due-count tab badge and daily progress bar.
   - Automatic **From Paragraph** fill-in-the-blank generator with tappable word chips.
   - Slide-to-delete with 5-second Undo, tactile reveal animations, and `Again / Hard / Good / Easy` interval previews.

---

## Getting Started

```bash
npm install
npm run typecheck
npm run lint
npm test
npm run android
```

---

## Documentation

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — Folder layout, SQLite + FTS5 schema (v2), and test architecture
- [docs/ANDROID_BUILD.md](docs/ANDROID_BUILD.md) — EAS Android APK / Play Store AAB build guide & pre-flight checklist
- [docs/BACKUP_FORMAT.md](docs/BACKUP_FORMAT.md) — Versioned v1 ZIP backup & restore specification
