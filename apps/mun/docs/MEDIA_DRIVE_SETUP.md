# Media tasks and Google Drive: setup

team.turon.one/tasks stores the media team's work in one Google account's Drive. The site only
gets the `drive.file` permission: it sees the files it made itself, nothing else in that Drive.

## 1. Google (once, by the owner of the Google Cloud project)

In [Google Cloud Console](https://console.cloud.google.com/), project `turon-516309` (the one
used for signing in on turon.one; not turonmun.com's):

1. **APIs & Services → Library → Google Drive API → Enable.**
2. **Google Auth Platform → Audience:** the app must be **In production**. In "Testing" Google
   ends the connection after 7 days.
3. **Google Auth Platform → Data access → Add scopes:** `https://www.googleapis.com/auth/drive.file`.
4. **Google Auth Platform → Clients → Create client:** type *Web application*, name
   "Turon media Drive", authorised redirect URI exactly `https://team.turon.one/tasks/drive`.
   Use a new client; leave the sign-in one alone.

## 2. Supabase (project `turon-one`, ref `acqfxuvnhmmgblkmcpnh`)

1. Apply `supabase/migrations/091_media_tasks.sql`.
2. **Edge Functions → Secrets:** `GOOGLE_DRIVE_CLIENT_ID` and `GOOGLE_DRIVE_CLIENT_SECRET` from
   the client above. Type them there; never put them in chat or in the repository.
3. Deploy the functions (always with this ref: `config.toml` still names the old project):

       supabase functions deploy media-drive push-send --project-ref acqfxuvnhmmgblkmcpnh

## 3. On the site (an Owner)

1. team.turon.one/tasks → **Team → Google Drive settings → Connect Google Drive**. Sign in with
   the account that will hold the files and tick the Drive box.
2. **Team → Add a person** for everyone, with the email they sign in with. Set the Head and the
   Director. Everyone on the list gets view-only access to the folder *Turon Media*.
3. Each person on an iPhone: open team.turon.one/tasks in Safari → Share → **Add to Home
   Screen** → open Turon Tasks → sign in → Alerts → **Turn on notifications** (iOS 16.4 or newer).

## Try first on a real iPhone

- A video of a few hundred MB, straight from Photos, with the screen locked halfway.
- A notification with the phone locked, then tapping it.
- Download of a photo (the save sheet) and of a large video (Google Drive).

## When something is wrong

| What people see | Why | What to do |
|---|---|---|
| "Google Drive isn't connected" | The account's password changed or access was removed | Google Drive settings → Connect again, same account |
| "Google Drive is full" | Free accounts have 15 GB, shared with Gmail and Photos | Free space or buy more, then reload the settings page |
| "Google couldn't give … access" | No Google account with that email | Add the person's Google email, or leave it: only large downloads need Drive |

Uploads go from the phone straight to Google in pieces of 8 MB. If a browser may not do that,
the pieces go through `media-drive` instead: slower, and it counts towards Supabase's traffic.
