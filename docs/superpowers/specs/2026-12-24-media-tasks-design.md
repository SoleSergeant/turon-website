# Media tasks: plan

Status: approved 2026-12-24. Preview: https://claude.ai/artifact/F2RmMuQcJfquhUtoKJeTqK

## Why
The Head or Director of Media gives tasks, the person with the task submits the work, and everything stays in one place with its caption. Everyone uses an iPhone, so there is no App Store app, but notifications must work.

**Goals:** give, submit, review and find media work from a phone; notifications; files go to Google Drive without anyone opening Drive.
**Not now:** posting to Instagram or Telegram, chat, other departments, several people on one task.
**It fails if** members go back to sending files in Telegram because uploading is harder here.

## Decided by the user
- The Head or Director gives tasks; the person with the task submits.
- iPhones, notifications, no app.
- Files are stored in Google Drive, and the platform puts them there itself.
- Every task and its finished work are kept with the caption.
- Members don't write a caption to submit (2026-12-24).

## Approaches to the Drive upload
1. **One Turon Google account, connected once by an Owner (recommended).** The phone sends the file straight to Drive with a one-time upload address from our server. Members need no Drive setup. All files belong to Turon and use that account's storage.
2. Each member connects their own Drive. Files would belong to members and could disappear when they leave.
3. Files go through our own storage first, then to Drive. It hits the free plan's 50 MB file limit, so most videos would fail.

A Google "service account" (a robot login) doesn't fit: reports say it has no storage of its own in a normal Google Drive.

## What people see (team.turon.one/tasks)
- **Tasks.** Members: their own, by status, nearest deadline first. Head and Director: everyone's, with "Needs your review" first and a New task button.
- **New task:** what it is, what to make, person, project, deadline. Can be edited or cancelled until it is approved.
- **Submit:** choose a video or photos, watch the upload, optional note. No caption. Nothing is sent before the upload has finished.
- **Review:** preview, download the file or open it in Drive. Approve, or ask for changes with a comment. The Head or Director can add the caption here; it is optional. Older versions stay until the approval, which deletes them: files (to Drive's trash, 30 days), thumbnails, notes and comments (user's decision, 2026-12-24).
- **Archive:** all approved work, searchable by title and caption, filter by project. Copy caption, download, open in Drive. Without a caption it says "No caption yet"; the Head or Director can add or change it at any time.
- **Alerts:** recent notifications, and turning them on.

Status: To do → Submitted → Approved. Submitted → Changes needed → Submitted again.

## Who can do what
| | Own tasks | All tasks | Give and review | Archive | Add members | Add a Head, connect Drive, delete |
|---|---|---|---|---|---|---|
| Member | yes | no | no | yes | no | no |
| Head / Director of Media | yes | yes | yes | yes | yes | no |
| Owner | yes | yes | yes | yes | yes | yes |

The rules are enforced in the database, not only hidden on screen. This is its own list of people (email + level). It gives no access to admin.turon.one, and the existing team Director level gives no access here.

## Notifications
- Member: new task, changes needed, approved, due tomorrow (10:00 Tashkent).
- Head and Director: work submitted, task overdue (10:00 Tashkent, once).
- They go to the person concerned only and name the task.
- The iPhone needs iOS 16.4 or newer, and the site added to the Home Screen from Safari. The page shows these steps until it's done.
- Reuses Turon Admin's sender and signing key. The team site gets its own Home Screen icon and its own notification worker. The worker only shows notifications: no caching.

## Google Drive
- Folders: `Turon Media / <project> / <date> <task>`. Files are named with the task and version, such as `Recap reel v2.mov`. The caption is also written in the Drive file's description when it's added or changed.
- Permission asked from Google: only files this platform creates (`drive.file`). It cannot read anything else in that account.
- The Google app must be "In production", not "Testing": in Testing the connection ends after 7 days.
- The connection key is kept in the database vault and never reaches a phone.
- An interrupted upload continues where it stopped. The upload address lasts a week. The page must stay open while uploading: iPhones pause web pages in the background.
- Files are private. The Turon Media folder is shared, view only, with the media team's emails. Removing someone from the list removes their access.
- A small preview picture (under 200 KB) is kept in our own private storage. If a video gives no picture, an icon shows instead.
- If Drive is full or disconnected, submitting says so, the note is kept, and Owners get a notification.
- **Download** (added 2026-12-24): anyone who can see a piece of work can download the original. Photos open the iPhone's save sheet (Save Image). Large videos download from Drive, because sending them through our server would use up the free plan's traffic; the person must be signed in to the Google account the folder is shared with. Step 1 of the build checks which video sizes can use the save sheet too.
- Deleting a task never deletes the Drive file.

## Build order
1. **Try the two risky parts on a real iPhone:** a notification from the Home Screen, and a large video going straight to Drive from Safari. Also try downloading a photo and a video back to the phone. Google's pages don't confirm that the browser may send to that address from our site. If it may not, small pieces go through our server instead; the screens stay the same.
2. Database: people, tasks, versions, comments and access rules (migration 091), with tests.
3. Drive connection and upload.
4. The screens.
5. Notifications and the daily reminders.
6. Tests of every level's access and the full flow, privacy page (work files in Google Drive), then live.

## Needed from the user
- The Google account that will hold the files. A free account has 15 GB, shared with its Gmail and Photos.
- Who is Head and who is Director of Media.
- Sign-in emails of the media team: the eight media people on the Team list have none yet (checked 2026-12-24).
- One iPhone for step 1.

## Calls made here, open to correction
The Head or Director writes the caption; one person per task; members see the whole archive but only their own open tasks; Heads can add members but only Owners add Heads; files private to the media team; Owners don't get everyday task notifications.
