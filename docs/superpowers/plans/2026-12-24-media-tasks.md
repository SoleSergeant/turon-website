# Media tasks Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** team.turon.one/tasks: the Head of Media gives tasks, members submit videos and photos from an iPhone, the files go to Google Drive by themselves, everyone concerned gets notifications.

**Architecture:** Postgres holds people, tasks, versions, files and notices; every write is an RPC that checks the level. One Edge Function, `media-drive`, talks to Google; its logic is in `core.ts` with Google, the database and the clock passed in, so Node and the browser tests run the same code against a fake Google. The phone uploads straight to Drive and falls back to pieces through the function if the browser is refused. Notifications reuse `push-send`.

**Tech Stack:** React + Vite (`apps/mun`), Supabase (Postgres RLS, Vault, pg_cron, Edge Functions), Google Drive API v3, Web Push.

**Spec:** `docs/superpowers/specs/2026-12-24-media-tasks-design.md`

## Global Constraints
- Next migration is **091**. Supabase ref `acqfxuvnhmmgblkmcpnh`. Never touch `SoleSergeant/turonmun`.
- Google scope: `drive.file` only. The refresh token stays in the Vault and never reaches a phone.
- Levels: `member`, `head`, `director` (head = director). Owner = `is_owner()`. The team Director level gives nothing here.
- Status: `todo → submitted → approved`; `submitted → changes → submitted`; `cancelled` until approved.
- Reminders at 10:00 Tashkent (05:00 UTC). Notifications name the task and go only to the person concerned.
- The worker only shows notifications: no fetch handler, no caching. English only. Contact: contact@turon.one.
- Nothing goes live (migration, function, merge) without the user's go-ahead.

## Review Focus
1. The upload is cut off (screen locked, network lost) → it continues from the last byte Google has. *(Task 3)*
2. "Send" pressed twice, or two Heads reviewing at once → one version, one decision. *(Task 1)*
3. A task is edited, reassigned or cancelled while the member is uploading → nothing lands on someone else's task. *(Task 1)*
4. Someone removed from the list still has the app open → reads and writes stop at once, and so do notifications. *(Tasks 1, 5)*
5. Drive is full or the connection was revoked → the member is told, the note stays, Owners get one notification, not one per try. *(Tasks 2, 4)*

### Task 1: Database (`091_media_tasks.sql`)
**Files:** Create `apps/mun/supabase/migrations/091_media_tasks.sql`; test `e2e/media.test.mjs`.
**Produces (tables, read through RLS):** `media_people`, `media_tasks`, `media_versions`, `media_files`, `media_notices`, `media_devices`, `media_drive`; private bucket `media-previews` (`<file id>.jpg`, 300 KB, JPEG).
**Produces (RPCs, signed in):** `media_level() → text|null`, `media_save_person(p_id, p_email, p_name, p_level) → uuid`, `media_remove_person(p_id)`, `media_save_task(p_id, p_title, p_brief, p_project, p_assignee, p_deadline) → uuid`, `media_cancel_task(p_id)`, `media_delete_task(p_id)`, `media_begin_file(p_task, p_name, p_mime, p_size) → jsonb`, `media_submit(p_task, p_files uuid[], p_note)`, `media_review(p_task, p_version, p_ok, p_comment)`, `media_set_caption(p_task, p_caption)`, `media_read_notices()`, `media_public_key()`, `media_save_device(...)`, `media_delete_device(p_endpoint)`.
**Produces (service role):** `media_drive_auth_get()`, `media_drive_auth_set(jsonb)`, `media_drive_problem(p_state, p_message)`, `media_push_claim()`, `media_daily()` (cron).
- [x] Failing tests: access matrix (visitor, outsider, team Director, member, other member, head, owner) for every table and RPC; the status machine incl. double submit, stale version number, comment required; reassignment; notices per event; reminders once; device rules
- [x] Migration; run `node --test e2e/media.test.mjs` → all pass; run the existing `permissions`, `hardening`, `push` files → still pass
- [x] Commit

### Task 2: Drive function
**Files:** Create `apps/mun/supabase/functions/media-drive/{google.ts,core.ts,index.ts}`; test `apps/mun/tests/mediaDrive.test.ts` with `apps/mun/tests/fakeGoogle.ts`.
**Produces:** `handle(action, body, deps) → { status, body }`. Actions: `status`, `connect`, `connected`, `disconnect`, `share`, `start`, `finish`, `discard`, `caption`; plus raw `PUT ?file=` (a piece) and `GET ?file=` (a download up to 20 MB). File name `<task> v<n>[ (i)].<ext>`, folders `Turon Media / <project> / <date> <task>` (task folder found by `appProperties.task`, so a renamed task keeps its folder).
- [x] Failing tests against the fake Google: folders made once, name and version, Origin passed on, resume returns the same address, size mismatch refused, full, revoked, wrong scope, sharing adds and removes, token never in an answer
- [x] Implement; `npm test` passes; commit

### Task 3: Uploader
**Files:** Create `apps/mun/src/lib/mediaUpload.ts`; test `apps/mun/tests/mediaUpload.test.ts`.
**Produces:** `uploadFile({ blob, url, send, relay, onProgress, signal, wait }) → Promise<void>`; pieces of 8 MB (multiple of 256 KB).
- [x] Failing tests: whole file, cut-off piece resumes at Google's `Range`, lost answer to the last piece, refused browser → relay, expired address → `UploadExpired`, cancel
- [x] Implement; pass; commit

### Task 4: Screens
**Files:** Create `apps/mun/src/lib/media.ts` (types, calls, pure helpers), `src/pages/media/*`, `src/components/media/*`; modify `src/App.tsx`, `src/pages/team/TeamDashboard.tsx`, `vercel.json` (CSP `connect-src https://www.googleapis.com`), `e2e/vercel-sim.mjs` if needed; tests `apps/mun/tests/media.test.ts`, `e2e/media.ui.test.mjs`.
Routes: `/tasks`, `/tasks/new`, `/tasks/archive`, `/tasks/alerts`, `/tasks/people`, `/tasks/drive`, `/tasks/:id`, `/tasks/:id/edit`, `/tasks/:id/submit`. The look is the approved preview.
- [x] Browser test of the whole flow against the real `core.ts` and the fake Google; screens; commit

### Task 5: Notifications and Home Screen
**Files:** Create `public/tasks-sw.js`, `public/tasks.webmanifest`, `public/icons/tasks/`, `src/lib/mediaPush.ts`; modify `src/main.tsx`, `src/lib/adminWorker.ts`, `functions/push-send/index.ts`, `scripts/host-meta.mjs` (`dist/tasks-app/`), `middleware.js`, `vercel.json`.
- [x] Tests: worker shows and opens the task, only this worker is kept on team., push-send still works when `media_push_claim` is missing; commit

### Task 6: Finish
- [x] Privacy page, CLAUDE.md, `e2e/README.md`, root `test:e2e` list, setup guide `apps/mun/docs/MEDIA_DRIVE_SETUP.md`; full test run; review of the branch; push. Live steps wait for the user.
