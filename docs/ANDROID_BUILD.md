# RECALL — Android Build & Release Guide

RECALL is an **Android-only** Expo (SDK 58) application using native modules (`expo-sqlite` with FTS5, `expo-image-picker`, `expo-document-picker`, `expo-file-system`, `expo-sharing`, `expo-haptics`, `expo-splash-screen`, `react-native-gesture-handler`, `react-native-svg`).

Build configuration in `app.json` enables **R8 minification**, **resource shrinking**, and per-weight Google Font subpath imports to keep release builds lean.

## Option 1: Cloud Build with EAS Build (Recommended — No Local Android SDK Required)

```bash
# 1. Authenticate with Expo
npx eas-cli@latest login

# 2. Link EAS project (first time or when switching accounts)
npx eas-cli@latest init

# 3. Build a standalone Preview APK (arm64-v8a — direct install on modern 64-bit Android phones)
npx eas-cli@latest build --platform android --profile preview

# 4. Build a Google Play Production AAB (delivers optimized installs for all Android ABIs)
npx eas-cli@latest build --platform android --profile production
```

> **Device compatibility:** Direct `preview` APKs target `arm64-v8a` (Android 7.0+ / modern 64-bit phones) to stay compact (~35 MB). Google Play `production` `.aab` uploads automatically generate per-device downloads for both 64-bit and 32-bit Android phones worldwide.

## Option 2: Local Android Build (`expo run:android`)

Prerequisites on Windows:
1. Install **JDK 17** and set `JAVA_HOME`.
2. Install **Android Studio** with Android SDK Platform 35, Build-Tools, and Platform-Tools (`adb`).
3. Set `ANDROID_HOME` and add `%ANDROID_HOME%\platform-tools` to `PATH`.
4. Connect an Android device with USB Debugging enabled (or launch an Emulator), then run:

```bash
npx expo run:android
```

## Pre-Release Verification Checklist

Run all checks before every EAS build:

```bash
npm ci --dry-run
npx expo install --check
npm run typecheck
npm run lint
npm test
npx expo export --platform android
```
