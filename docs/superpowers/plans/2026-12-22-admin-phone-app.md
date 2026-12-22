# Turon Admin phone app: plan

**Goal:** admin.turon.one installs as an app with a phone layout and notifications.
**Architecture:** static manifest + push-only service worker on the admin host; phone layout inside the existing
React admin; Postgres triggers count new items per topic, pg_cron calls an Edge Function that sends Web Push.
**Spec:** docs/superpowers/specs/2026-12-22-admin-phone-app-design.md
**Execution:** in this session, task by task.

## Constraints
- Service worker `/admin-sw.js`: no fetch handler. Registered only on admin.turon.one.
- Notification text: project + count only. At most one per topic per 10 minutes (Telegram stop: at once).
- Migration number 087. New read-only RPCs go in `READ_RPCS`.

## Review focus
- Two people sharing one phone: the last to subscribe owns the endpoint; the first stops getting messages on it.
- Admin demoted after subscribing: gets nothing for topics they lost.
- Trigger or queue failure: the application is still saved.
- Expired subscription (404/410): removed, others still sent.
- Scanner blocked or no camera: name search still works.

## Tasks
- [x] 1. Installable: `admin.webmanifest`, icons, `host-meta.mjs` tags, `admin-sw.js`, `main.tsx`; routing tests.
- [x] 2. `lib/adminApp.ts` `appTabs(memberships)` + unit tests; `AppTabBar.tsx`; layout.
- [x] 3. Phone cards: `ApplicantCard.tsx`, `DecisionBar.tsx`, `usePhone()`; Delegates, Chairs, Volunteers, Debate.
- [x] 4. Check-in: `?scan=1`, scan next, no keyboard pop-up on phones.
- [x] 5. Push database: `087_admin_push.sql`; e2e permission, grouping and failure tests.
- [x] 6. Push sender: `functions/push-send` (`webpush.ts` tested against the RFC 8291 example).
- [x] 7. `/app` page: install + switches; unsubscribe on log out.
- [x] 8. Phone screenshots, whole test suite, CLAUDE.md.
