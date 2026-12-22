# Turon Admin as a phone app: design

Approved in chat on 2026-12-22 ("Yes, not public. Build it").

**Why:** the team should keep up with applications and run event-day check-in from a phone, without a laptop.

**What:** admin.turon.one becomes an app you install from the browser (Android, iPhone, computer), with
notifications. Not in the App Store or Google Play, and not advertised anywhere public.

## What people get
- **Opens as an app:** name "Turon Admin", the Turon icon, full screen, stays signed in. Two-step sign-in unchanged.
- **Bottom bar** (under 1024px): Today (or Overview), Applications, Check-in, More. Only what the level may open.
  A tab that covers several lists opens a small sheet to pick one, with waiting counts. More = the full menu.
- **Applications:** cards instead of tables on phones (delegates, chairs, volunteers, debaters). Tap one for the
  answers; Accept / Waitlist / Reject stay at the bottom. Vibe, Research already work this way.
- **Check-in:** TuronMUN opens with the scanner on; after confirming, it is ready for the next person. Name search
  as backup. Debate and Vibe have no QR codes, so they open on name search.
- **Notifications:** per device, each person picks: delegate, chair and volunteer applications, contact messages,
  debate registrations, Vibe / Research / team applications, Telegram sender stopping by itself. Only topics their
  level may see. Text = project and count, never a name. Grouped: at most one per topic every 10 minutes.
- **App and notifications page** (`/app`, linked at the bottom of the menu): how to install, and the switches.

## Not doing
Store apps, offline check-in (needs internet), phone versions of seat allocation / form editing, bulk actions on
phone cards (still there on a laptop).

## Approaches
1. **Installed web app (picked):** same code, sign-in and permissions; free; updates with the site.
2. Native wrapper (Capacitor): needed only for the stores; $99/year Apple fee, reviews, signing. Can wrap this later.
3. Separate React Native app: every admin screen written twice.

## Rules
- The service worker only shows notifications. **No fetch handler, no caching:** the old one caused 503s.
  `main.tsx` keeps removing every other service worker.
- Who gets what is checked when sending, not only when subscribing: a removed or demoted admin stops at once.
- Logging out removes the phone's subscription.
- A failure in notifications must never block an application or a message being saved.
- Subscription addresses may only point at the browsers' own push services (no requests to arbitrary hosts).
- The push signing key is made by the function itself and kept in the Vault; nobody copies it.
