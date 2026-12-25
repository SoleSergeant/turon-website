# End-to-end tests

Tests the whole of turon.one (hub, TuronMUN, Turon Debate, Vibe Turon, Turon Research, admin, chair)
against a **local** copy of the `turon-one` database. Nothing here talks to the live site or the live
Supabase project:

- `lib/db.mjs` refuses any Supabase URL that isn't `127.0.0.1` / `localhost`.
- The browser maps the real host names (`turon.one`, `mun.turon.one`, `vibe.turon.one`, …) to
  `vercel-sim.mjs` on this machine, with the proxy switched off. Every page must carry the
  `x-e2e-local` header from that server, or the run stops at once.
- Requests to any other host (Google Fonts, turonmun.com photos) are blocked.

## Run

Needs Docker, the Supabase CLI **v2** (`npm i -g supabase@2`; v3 uses a different config file that `setup.sh` doesn't edit) and Chromium + Playwright.

```bash
e2e/setup.sh
```

```bash
e2e/build.sh
```

```bash
npm run test:e2e
```

`setup.sh` starts a local Supabase (`project_id = turontest`), applies `apps/mun/supabase/migrations`
in order (skipping 006, as on live) and saves the rows the migrations create to `.state/baseline.sql`.
Extra migration files that live on other branches can be passed as arguments
(e.g. `e2e/setup.sh path/to/072_telegram_server_sender.sql`). `build.sh` builds `dist/` with the
production `VITE_*` URLs, but with Supabase at `https://api.turon.test` (proxied to the local stack).
Each test file starts from an empty database (`resetDb()`), so they can run in any order.

## What each file covers

| File | What |
|---|---|
| `routing.test.mjs` | `middleware.js` + `vercel.json`: which file every host/path gets, redirects of the old addresses, CSP, HSTS, `noindex` on previews |
| `permissions.test.mjs` | 309 checks: who sees which rows and who may call which function, for every level in `apps/mun/docs/ADMIN_V2_SPEC.md` §1 (owner, leads, reviewers, desks, academics, logistics, judges, chair, applicants, visitors) |
| `program-lifecycle.test.mjs` | Vibe/Research rules in the database: closed → open → apply/join/leave → team limits → closed → decide → check-in → finished → next round |
| `vibe.ui.test.mjs` | Vibe Turon in the browser, coming soon → next year's round |
| `research.test.mjs` | Turon Research in the database: the accepted student's checklist, a parent's permission by code, offers to help, who reads what |
| `research.ui.test.mjs` | Turon Research pages, dates on the front page, the four-step form with sign-in last, edit, accept, parent's permission, helpers, withdraw |
| `school.test.mjs` | The Research School's weeks in the database: who writes, comments, marks attendance, moves students, opens pictures |
| `school.ui.test.mjs` | A team writes on a phone, saving through a lost connection, two people in one part, the group leader's page, Admin → School |
| `mun.ui.test.mjs` | TuronMUN: form closed → open → register → accept → paid → seat → chair → check-in → new season → history |
| `debate.ui.test.mjs` | Turon Debate: registration closed/open → register → accept → check-in → judge scores → rankings → history |
| `admin.ui.test.mjs` | Admin redesign: every level's landing page and menu (each entry opens), Today counts vs the database, the Telegram alert rule, the project dropdown, "View as" (read-only: a decision is not saved), counts updating after a real decision, phone and dark theme |
| `shared.ui.test.mjs` | Sign-in, admin landing pages per level, password reset by email (local Mailpit), Accounts page |
| `public.ui.test.mjs` | Public pages while applications are closed and open, Updates, contact form (missing fields, bot trap), volunteer form with a parent's consent, admin lists at phone width, team page layout shift |
| `hardening.test.mjs` | The December 2026 security fixes (migration 086) against the database |
| `director.ui.test.mjs` | The team Director level (migration 090): what it may read and change in the database, its one page on team.turon.one/admin, and an owner adding one in Admin accounts |
| `push.test.mjs` | Turon Admin notifications (migration 087): who may subscribe, who gets what, grouping, and that a failure never blocks an application |
| `app.ui.test.mjs` | Turon Admin as a phone app: install files, bottom bar per level, cards and decisions, check-in with a simulated camera, notification settings, a push shown by the real service worker |
| `media.test.mjs` | Media tasks (migration 091): who sees and does what, versions, notifications, reminders |
| `media-drive.test.mjs` | The `media-drive` function with the local database and a fake Google (`lib/fake-google.mjs`): connection, folders, names, sharing, a full or lost Drive, downloads |
| `media.ui.test.mjs` | team.turon.one/tasks on a phone: give, upload (also over a bad connection), review, archive, download, team list, Drive settings, Home Screen and notifications |
| `live.ui.test.mjs` | Live committee session in two browsers (chair's Command Center + a delegate's Live Session) over Realtime: session start, current speaker, speakers list additions/removals, motions, nothing from other committees |
| `forms.ui.test.mjs` | Long forms as people use them: leaving the tab, reload, lost connection, a deadline that passes meanwhile, extra questions reaching the reviewer, applying again next season |
| `mun-story.ui.test.mjs` | Position papers (size limit, review window), the chair's windows, and a new season starting clean for a returning delegate and chair |
| `together.ui.test.mjs` | Two admins deciding on the same person; on a phone Back closes the person; no internet while deciding |
| `small-things.ui.test.mjs` | Committee buttons and messages on a phone, a score typed too high, the Telegram page when the server doesn't answer |
| `admin-calls.test.mjs` | Seats, corrections, attendance and past awards, people search, public debate numbers, called directly |
| `layout.test.mjs` | Every hub stop fits at 1366×633, 1024×768, 768×1024, 390×664, 360×640; no sideways scrolling on the project sites at phone widths |

Screenshots go to `.state/shots/` (not committed). Test accounts are `*@test.local` with the
password in `lib/db.mjs`.

## Load test (conference day)

```bash
npm run test:load
```

`e2e/load.mjs` (not part of `test:e2e`; local stack only, Realtime on). MUN: 4 committees × 30 delegates
+ 2 chairs, all with the live session open while the chairs run a roll call, a speakers list, a vote and
the timer at once. Debate: 20 judges scoring every team and voting every pairing at once. Options:
`COMMITTEES`, `DELEGATES`, `JUDGES`, `TEAMS`, and `MODE=filtered|old` to compare with the earlier
subscription code. The local Realtime has the same limits as the Supabase free plan (100 messages a
second, 200 connections), so a run that reports rate-limit hits would fail the same way live.
The harness keeps at most 48 HTTP requests open (`MAX_HTTP`): one process holding hundreds of users'
sockets overloads the local gateway, which real users on their own phones don't.
