# Turon Admin, native Android app: design

Approved in chat 2026-12-22 ("Build the real native app, Android first"). Replaces nothing: admin.turon.one and its
installable web version stay as they are, also for iPhone users.

## Why
The team wants an app they install from a file, like an .exe, with its own screens. Not a browser that looks like an app.

## Goals
- An APK that installs Turon Admin on Android. Real Android views (React Native), no WebView anywhere.
- The jobs people do on a phone: see what's waiting, decide applications, check people in with the camera, get notified.
- Same logins, two-step codes, levels and database. The database decides who may do what, as now.
- Private: only admins can get the file. The app says when a newer version is out.
- iPhone can follow from the same code.

## Not in the app (stays on the website)
Website text, seats, rounds, Telegram, awards, certificates, messages, judging, email sending, exports, deleting, bulk decisions.
A line on Today for one of these opens the website in the phone's browser.

## Approaches
1. **React Native (Expo): picked.** Native views, and the rules in `apps/mun/src/lib` (who sees what, Today counts) are
   shared, not copied. One code base for Android now and iPhone later.
2. Kotlin: also native, but every rule would be written twice, and iPhone would mean a third version.
3. The web pages packed in an APK: least work, but it's what the user said they don't want.

## Screens
- **Sign in:** email + password, or Google (opens Google's page in the phone's browser and returns to the app). Then the
  authenticator code when the account has one.
- **Today:** alerts, then what's waiting per project with the oldest; pull down to refresh.
- **Applications:** lists the level may open (delegates, chairs, volunteers, debate, Vibe, Research), search, status filter.
  Opening one shows all answers and Accept / Waitlist / Reject at the bottom; phone, email and Telegram open their apps.
  Chairs: accepting asks for committee and role.
- **Check-in:** TuronMUN opens with the camera; Debate and Vibe by name. Confirm, undo, and back to the camera.
- **More:** notifications, version, light / dark (follows the phone), open the website, log out.

## Notifications
Android needs Firebase Cloud Messaging. Same topics, queue and rule as migration 087 (project + count, never a name).
Migration 088 adds the phones' tokens; `push-send` also sends to them when the secret `FCM_SERVICE_ACCOUNT` exists.
Without the user's Firebase file the app builds and works; notifications show as "not set up yet".

## Private download
Private storage bucket `admin-app` + table `app_releases` (version code, name, notes, path). On admin.turon.one → App and
notifications: admins get "Download for Android" (5-minute link); Owners can upload a new version. The app compares its own version code.

## Constraints
- The GitHub repo is public: never commit the APK, the signing key or Firebase's service account.
- Every update must be signed with the same key, or phones refuse it. The user keeps the key file.
- The login is kept in Android's encrypted storage and removed on logout.
- Free Supabase plan: files up to 50 MB.
- Nothing changes on the live database or site without the user's yes.
