# Telegram sender: setup

Admin → Telegram queues messages; the `telegram-send` Edge Function sends them
from the TuronMUN account, one every 30–60 s, outside quiet hours. It replaced
the TuronMUN Sender desktop app (retired 2026-11-30; its database functions
were removed in migration 072, so an old copy can't send).

## How it works

```
pg_cron "telegram-send" (every 15 s) → public.telegram_tick()
  is a message due? (switch on, queue not empty, gap passed,
                     not quiet hours, no Telegram wait)
  yes → POST https://<ref>.supabase.co/functions/v1/telegram-send
          telegram_next()   takes one message, sets the next gap
          connect as TuronMUN (GramJS + TG_SESSION)
          @username → user (cached in telegram_peers)
          send (**bold**, __italic__)
          telegram_finish() sent / failed / retry / stop
```

The database decides when a message is due, so extra or overlapping calls to
the function can't send faster or twice.

| Telegram says | What happens |
|---|---|
| sent | `sent`, Contacted is ticked on the delegate / debater |
| `FLOOD_WAIT_X` | message goes back in the queue, nothing is sent for X s + 30 s |
| `PEER_FLOOD` (spam limit) | **the sender switches off**, the reason shows in the panel. Wait at least a day before switching on again |
| login broken (`AUTH_KEY_UNREGISTERED`, `SESSION_REVOKED`, …) | **the sender switches off**: log in again (below) |
| unknown username, privacy settings, blocked, deleted account, bot | `failed` with a plain reason; the next person goes ahead |
| connection problem before sending | back in the queue (gives up after 5 tries) |
| connection problem while sending | `failed`, "check whether it arrived" (never resent) |

A message stuck in "sending" for 10 minutes is marked failed the same way.

## First-time setup (once)

1. **api_id / api_hash**: sign in at https://my.telegram.org with the TuronMUN
   phone → API development tools → create an app (any name, platform "Other").
2. **Login** on your own computer (Node 18+), with the TuronMUN phone nearby:
   ```bash
   cd apps/mun/scripts/telegram-login
   npm install
   npm run login
   ```
   It asks for api_id, api_hash, the phone number, the code and the 2-step
   password, and prints `TG_SESSION`.
3. **Secrets**: Supabase → `turon-one` → Edge Functions → Secrets → add
   `TG_API_ID`, `TG_API_HASH`, `TG_SESSION`. Never paste them in chat, the repo
   or a message: `TG_SESSION` is a full login to the account.
4. **Switch on**: Admin → Telegram → Switch on. Queue one message to your own
   username first, then a batch of 2–3 people.

Already done in `turon-one` (2026-11-30): migration 072, the `telegram-send`
function, the pg_cron job, and the Vault entries `telegram_send_url` and
`telegram_send_key` (the function URL and the public anon key).

## Day to day

- **Switch off / on**: Admin → Telegram. Off keeps the queue; nothing is lost.
- **Quiet hours**: Admin → Telegram (default 22:00–08:00 Tashkent time).
- **To end it for good**: Telegram → Settings → Devices → end the
  "Turon admin sender" session. The next run switches the sender off with
  "the Telegram login stopped working".
- **Log in again**: repeat steps 2–3 and replace `TG_SESSION`.
- **Ban risk**: cold messages to people who haven't saved the account are what
  Telegram limits. Keep batches to people who registered with us; if a
  `PEER_FLOOD` stop happens, wait a day and send smaller batches.

## Notes

- GramJS (`npm:telegram@2.26.22`) is archived upstream; its maintained fork is
  `teleproto`. It works today. If it breaks, switch the imports in the
  function and the login script to `teleproto`.
- If Telegram starts ending the session because every run connects afresh
  from Supabase, the same function code can run on a small VPS instead.
