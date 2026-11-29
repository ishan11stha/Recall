This is an **Android-only** Expo/React Native mobile application (`platforms: ["android"]`). Prioritize Android-first patterns, native ergonomics, performance, and lean APK/AAB builds.

## Expo has changed — do not trust your training data

Expo ships breaking changes every SDK release. APIs you remember are likely renamed, moved, or removed. Before writing any code that touches an Expo, EAS, or React Native API:

1. Read the major version of the `expo` package in `package.json`.
2. Fetch the matching versioned docs: `https://docs.expo.dev/versions/v<major>.0.0/`
3. For anything else, fetch https://docs.expo.dev/llms.txt — an index of all Expo docs with corrections to common LLM misconceptions. Follow its links to the specific page you need; never answer from memory.

## Commands

Use `bunx` instead of `npx` if the project uses bun (`bun.lock` present).

```bash
npx expo install <package>  # ALWAYS use instead of npm/yarn/pnpm/bun add — resolves SDK-compatible versions
npx expo start              # start the dev server
npx expo lint               # lint
npx tsc --noEmit            # typecheck
npx expo-doctor             # diagnose dependency and config issues
npx expo install --fix      # fix incompatible package versions
```

Run lint and typecheck before declaring any task done.

## Navigation & Routing

- Use **Expo Router** for all navigation. Routes live in `app/` (`app/(tabs)/` for the 3 core tabs: Notes, Mind Map, Review; `app/notes/` and `app/flashcards/` for detail/study screens). Keep non-route code (components, database, services, theme, utils) in `src/`.
- Import `Link`, `router`, and `useLocalSearchParams` from `expo-router`.
- Docs: https://docs.expo.dev/router/introduction.md

## RECALL Architecture & Build Guardrails

- **Lean 3-Tab Scope:** Keep the UI ultra-clean and minimalist (generous whitespace, monochrome surfaces + one subtle accent, single-column focus) centered on **Notes**, **Mind Map**, and **Review**.
- **No raw SQL in UI screens:** All SQLite/FTS5 queries belong in `src/database/repositories/` or `src/services/`.
- **Keep APK lean:** Only keep native Expo/RN dependencies actively used by the app. Maintain R8 minification & resource shrinking in `app.json` (`expo-build-properties`).
- **EAS & Lockfile hygiene:** Keep `.npmrc` (`legacy-peer-deps=true`) committed and verify `npx expo install --check` and `npm ci --dry-run` before triggering EAS builds.

## Building with EAS

Use EAS to build, sign, and submit the app in the cloud (`eas build`, `eas submit`) and to ship over-the-air updates (`eas update`) — no local Xcode or Android Studio required. Run EAS CLI as `bunx eas-cli <command>` in Bun projects, or `npx eas-cli@latest <command>` otherwise; substitute that for bare `eas` in docs examples.
Docs: https://docs.expo.dev/eas/index.md

## Rules

- If `ios/` and `android/` directories do not exist, they are generated (Continuous Native Generation). Never create or edit them by hand — configure native behavior in `app.json` and config plugins.
- Expo Go only includes its bundled native modules. After adding a library with native code, the app needs a development build: `npx expo run:ios|android` locally, or `eas build --profile development`.
- Prefer recommended Expo modules over third-party libraries, and check your available skills before adding dependencies. Docs: https://docs.expo.dev/versions/latest/index.md
