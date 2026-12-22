# Native Admin App Implementation Plan

**Goal:** an installable Android app for Turon's admins, from `apps/admin-app`.
**Architecture:** Expo / React Native app that imports the pure rules from `apps/mun/src/lib` through Metro; data calls are
in `src/data.ts`. Server side: migration 088 (phones' tokens, releases) and Firebase sending in `push-send`.
**Tech stack:** Expo, React Native, TypeScript, supabase-js, expo-camera, expo-notifications, Gradle.
**Spec:** docs/superpowers/specs/2026-12-22-native-admin-app-design.md

## Global constraints
- Android package `one.turon.admin`, name "Turon Admin", link scheme `turonadmin`.
- No WebView. Touch targets at least 48dp. Texts as on the website. Notifications never contain a name.
- Nothing secret in the repo (it's public).

## Review focus
- Session expired or access removed while the app is open: back to sign-in / "no access", never an empty list.
- No internet: say so and offer Retry; a decision or check-in that failed must not look saved.
- Two desks check in the same person: the list refreshes every 20 s, an arrived person shows "Already checked in".
- Camera refused: search by name works, with a way to the settings.
- Two-step account: no data before the code.

## Tasks
- [ ] 1. App skeleton, theme, icon; shared rules resolve; type check passes.
- [ ] 2. Sign in (password, Google, code), session, log out.
- [ ] 3. Today + tab bar by level (`appTabs()`).
- [ ] 4. Application lists, detail, decisions, chairs' committee and role.
- [ ] 5. Check-in with camera and by name.
- [ ] 6. Migration 088 + `push-send` to Firebase + app side; database tests.
- [ ] 7. Private download on the App page + new-version notice.
- [ ] 8. Tests of the real screens against the local database, signed APK, start it on an emulator.
