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
          connect as TuronMUN (GramJS + session from Vault)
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

## First-time setup (once, all in the browser)

1. **api_id / api_hash**: sign in at https://my.telegram.org with the TuronMUN
   phone number → API development tools → create an app (any name, platform
   "Other").
2. **Log in**: Admin → Telegram → "Log in to Telegram": api_id, api_hash, the
   phone number → Send code → the code Telegram sends to the TuronMUN app →
   the 2-step password if the account has one.
   The `telegram-login` function (owner only) does the login on the server and
   keeps api_id, api_hash and the session in the Vault secret `telegram_auth`
   (encrypted, migration 073). The session never reaches the browser.
3. **Switch on**: Admin → Telegram → Switch on. Queue one message to your own
   username first, then a batch of 2–3 people.

Already done in `turon-one` (2026-11-30): migrations 072 + 073, the
`telegram-send` and `telegram-login` functions, the pg_cron job, and the Vault
entries `telegram_send_url` and `telegram_send_key` (the function URL and the
public anon key).

## Day to day

- **Switch off / on**: Admin → Telegram. Off keeps the queue; nothing is lost.
- **Quiet hours**: Admin → Telegram (default 22:00–08:00 Tashkent time).
- **To end it for good**: Telegram → Settings → Devices → end the
  "Turon admin sender" session. The next run switches the sender off with
  "the Telegram login stopped working".
- **Log in again** (after a "login stopped working" stop): Admin → Telegram →
  Log out, then log in as in step 2.
- **Log out**: Admin → Telegram → Log out ends the session in Telegram and
  deletes it from Vault.
- **Ban risk**: cold messages to people who haven't saved the account are what
  Telegram limits. Keep batches to people who registered with us; if a
  `PEER_FLOOD` stop happens, wait a day and send smaller batches.

## Notes

- GramJS (`npm:telegram@2.26.22`) is archived upstream; its maintained fork is
  `teleproto`. It works today. If it breaks, switch the imports in both
  functions to `teleproto`.
- If Telegram starts ending the session because every run connects afresh
  from Supabase, the same function code can run on a small VPS instead.
