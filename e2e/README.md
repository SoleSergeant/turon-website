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
| `research.ui.test.mjs` | Turon Research site and apply form, open → apply → edit → reject → result |
| `mun.ui.test.mjs` | TuronMUN: form closed → open → register → accept → paid → seat → chair → check-in → new season → history |
| `debate.ui.test.mjs` | Turon Debate: registration closed/open → register → accept → check-in → judge scores → rankings → history |
| `admin.ui.test.mjs` | Admin redesign: every level's landing page and menu (each entry opens), Today counts vs the database, the Telegram alert rule, the project dropdown, "View as" (read-only: a decision is not saved), counts updating after a real decision, phone and dark theme |
| `shared.ui.test.mjs` | Sign-in, admin landing pages per level, password reset by email (local Mailpit), Accounts page |
| `layout.test.mjs` | Every hub stop fits at 1366×633, 1024×768, 768×1024, 390×664, 360×640; no sideways scrolling on the project sites at phone widths |

Screenshots go to `.state/shots/` (not committed). Test accounts are `*@test.local` with the
password in `lib/db.mjs`.
