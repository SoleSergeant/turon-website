# UI audit: every Turon site

> **All issues below were fixed on 27 December 2026** (branch `claude/determined-tesla-g86eo0`; live once merged). What is still open, and before and after pictures: [section 0](#0-after-the-fixes). The rest of this file is the original report, kept as it was.

Checked on 27 December 2026. No code was changed during the check. Everything ran on a local copy with made-up people; the live sites were only read (page heads, share images, links, Lighthouse).

**How to read it.** Issues are numbered H (High), M (Medium) and L (Low). Screenshots are in [`ui-audit/`](ui-audit/). File paths without a folder in front start at `apps/mun/src/`. In full-page screenshots the menu bar can appear in the middle of the page; that comes from the screenshot, not the site.

## 0. After the fixes

Every issue in section 3 (H1–H7, M1–M26, L1–L18) has a fix in the code. The changed pages were opened again on the local copy, at phone and desktop size, with the same accessibility scan.

**Before and after:** [when loading fails](ui-audit/after/1-when-loading-fails.jpg) · [forms and sign-in](ui-audit/after/2-forms.jpg) · [admin panel](ui-audit/after/3-admin.jpg) · [public pages](ui-audit/after/4-public.jpg) · [Android app](ui-audit/after/5-android.jpg)

**Found while fixing, not in the original report (fixed too):** on the TuronMUN application forms, the "Draft saved" bar was hidden under the menu.

**Decided by the team:** the phone number in the TuronMUN footer and the personal Telegram link stay public; the hidden message is gone (M22); "Parents" is no longer offered as a debate side.

**Still needs a person**

- **M24:** the Observer card now says "Not open yet" until an owner adds a new form link in Website text → Registration.
- **M26:** the fix is in Android app 1.0.8, built on 27 December 2026. An owner uploads it in admin.turon.one → App and notifications.

The live database was checked (read only): no saved text there overrides the new Observer, debate side or Research email wording.

## 1. Summary

The sites are in good shape when everything loads. 156 pages and page states were opened at three sizes: nothing scrolls sideways, no image is broken or missing its description, no link in the menus or footers is dead (Instagram couldn't be checked), and every public page has a working share image. Lighthouse on six live pages gives 94–100 for speed and 100 for accessibility and SEO. Nobody could open a page they shouldn't.

**The main weakness is what people see when something fails to load.** Many pages then say something untrue instead of "couldn't load, try again".

There are **no Critical** issues, **7 High**, **26 Medium** and **18 Low**.

### The five most important fixes

1. **Never say "you have nothing" or "you have no access" when loading failed** (H1, H2, H3). An accepted delegate is told "You haven't applied yet", an owner is told the account has no admin access, and admin lists look empty.
2. **Show every problem next to its field on the team and Vibe application forms** (H6). They show one problem at a time, at the bottom. The open team roles close on 15 January.
3. **Say in the Research acceptance email that the student must confirm the place** (H7). Today it only says details will come later. An owner can fix this in Admin → Website text → Emails, without code.
4. **Stop admin pages from scrolling into an empty dark area** (H4). One small change fixes all four pages.
5. **Make the applicant windows work with a keyboard and screen reader** (H5). One shared window component would replace four separate ones.

## 2. Coverage

**What the words mean**

- **pass**: checked, and no High or Medium issue touches it. It can still have a Low note.
- **fail (…)**: at least one High or Medium issue touches it at that size; the number says which.
- **States**: loading and a failing server were checked on every page that loads data. Empty and closed states were checked too, except where the cell says "empty not checked".
- **Preview cover**: read from the live site. Private pages have no public cover to check.
- The automatic accessibility scan ran at phone and desktop size. Tablet cells cover what is visible.
- Dark mode exists only on admin.turon.one. All its pages were checked in dark and light at tablet size and in light at phone and desktop size.

#### turon.one (hub)

| Page | Mobile 375 | Tablet 768 | Desktop 1440 | States | Preview cover |
|---|---|---|---|---|---|
| `/` | pass | pass | pass | no states (static) | pass |
| `/#numbers` | pass | pass | pass | no states (static) | pass |
| `/#projects` | pass | pass | pass | no states (static) | pass |
| `/#milestones` | pass | pass | pass | no states (static) | pass |
| `/#about` | pass | pass | pass | no states (static) | pass |
| `/#join` | pass | pass | pass | no states (static) | pass |
| `/#faq` | pass | pass | pass | no states (static) | pass |
| `/#contact` | pass | pass | pass | no states (static) | pass |
| `/privacy` | pass | pass | pass | no states (static) | pass |
| `/no-such-page` | pass | pass | pass | no states (static) | error page |

#### mun.turon.one

| Page | Mobile 375 | Tablet 768 | Desktop 1440 | States | Preview cover |
|---|---|---|---|---|---|
| `/` | pass | pass | pass | fail (M1, M8, M13) | pass |
| `/about` | pass | pass | pass | pass | pass |
| `/event-updates` | pass | pass | pass | pass | pass |
| `/committees` | pass | pass | pass | fail (M1) | pass |
| `/register` | pass | pass | pass | fail (M8) | pass |
| `/login` | pass | pass | pass | fail (M9) | pass |
| `/signup` | pass | pass | pass | fail (M9) | pass |
| `/reset-password` | pass | pass | pass | pass | pass |
| `/reset-password-change` | pass | pass | pass | pass | pass |
| `/schedule` | fail (M17) | fail (M17) | fail (M7, M17) | fail (M1) | pass |
| `/resources` | pass | pass | pass | pass | pass |
| `/contact` | pass | pass | pass | fail (M10) | pass |
| `/past-conferences` | pass | pass | pass | pass | pass |
| `/awards` | fail (M7) | pass | fail (M7) | pass | pass |
| `/verify` | pass | pass | pass | pass | pass |
| `/verify/AUDIT12345` | pass | pass | fail (M7) | pass | fail (M16) |
| `/verify/AUDITLONG1` | pass | pass | fail (M7) | pass | fail (M16) |
| `/verify/NOPE000000` | pass | pass | fail (M7) | pass | fail (M16) |
| `/seasons/1` | pass | pass | pass | pass | pass |
| `/seasons/2` | pass | pass | pass | pass | pass |
| `/seasons/3` | pass | pass | pass | pass | pass |
| `/seasons/4` | pass | pass | pass | pass | pass |
| `/seasons/5` | pass | pass | pass | pass | pass |
| `/seasons/6` | pass | pass | pass | pass | pass |
| `/seasons/7` | pass | pass | pass | pass | pass |
| `/seasons/camu` | pass | pass | pass | pass | pass |
| `/chair-login` | pass | pass | pass | pass | pass |
| `/no-such-page` | pass | pass | pass | pass | error page |
| `/register/delegate` | pass | pass | pass | pass | pass |
| `/register/chair` | pass | pass | pass | pass | pass |
| `/register/volunteer` | pass | pass | pass | pass | pass |

#### mun.turon.one/dashboard (signed-in delegate)

| Page | Mobile 375 | Tablet 768 | Desktop 1440 | States | Preview cover |
|---|---|---|---|---|---|
| `/dashboard` | fail (M20, M23) | fail (M20) | fail (M20) | fail (H1, M11, M20) | private, not shared |
| `/dashboard/application` | fail (M23) | pass | pass | fail (H1, M11) | private, not shared |
| `/dashboard/committee` | fail (M14, M23) | pass | fail (M14) | fail (H1, M11) | private, not shared |
| `/dashboard/live` | fail (M23) | pass | pass | fail (M11) | private, not shared |
| `/dashboard/messages` | fail (M23) | pass | pass | fail (H1, M11) | private, not shared |
| `/dashboard/history` | fail (M23) | pass | pass | fail (M3, M11) | private, not shared |
| `/dashboard/settings` | fail (M23) | pass | pass | fail (M11) | private, not shared |

#### chair.turon.one

| Page | Mobile 375 | Tablet 768 | Desktop 1440 | States | Preview cover |
|---|---|---|---|---|---|
| `/` | pass | pass | pass | fail (H1) | pass |
| `/dashboard` | fail (M23) | fail (M23) | pass | fail (H1) | private, not shared |
| `/announcements` | fail (M23) | fail (M23) | pass | fail (H1); empty not checked | private, not shared |
| `/papers` | fail (M23) | fail (M23) | pass | fail (H1); empty not checked | private, not shared |
| `/awards` | fail (M23) | fail (M23) | pass | fail (H1); empty not checked | private, not shared |
| `/schedule` | fail (M17, M23) | fail (M17, M23) | fail (M17) | fail (H1); empty not checked | private, not shared |
| `/delegates` | fail (M23) | fail (M23) | pass | fail (H1); empty not checked | private, not shared |
| `/command` | fail (M23) | fail (M23) | pass | fail (H1); empty not checked | private, not shared |

#### debat.turon.one

| Page | Mobile 375 | Tablet 768 | Desktop 1440 | States | Preview cover |
|---|---|---|---|---|---|
| `/` | pass | pass | pass | pass | pass |
| `/login` | pass | pass | pass | pass | pass |
| `/register` | fail (M7) | pass | fail (M7) | fail (H3, M9) | pass |
| `/register (already applied)` | pass | pass | fail (M7) | fail (H3) | private, not shared |
| `/certificates` | pass | pass | pass | fail (M3) | pass |
| `/verify/AUDITDEB01` | pass | pass | pass | pass | fail (M16) |
| `/no-such-page` | pass | pass | pass | pass | error page |

#### vibe.turon.one (hidden from the public today)

| Page | Mobile 375 | Tablet 768 | Desktop 1440 | States | Preview cover |
|---|---|---|---|---|---|
| `/` | pass | pass | pass | pass | pass (shows the nameless cover) |
| `/apply` | fail (M7) | pass | pass | fail (M3) | pass (shows the nameless cover) |
| `/apply (signed in)` | pass | pass | fail (M7) | fail (H6, M3) | private, not shared |
| `/apply (already applied)` | pass | pass | pass | fail (M3) | private, not shared |
| `/no-such-page` | pass | pass | pass | pass | error page |

#### research.turon.one

| Page | Mobile 375 | Tablet 768 | Desktop 1440 | States | Preview cover |
|---|---|---|---|---|---|
| `/` | pass | pass | pass | no states (static) | pass |
| `/about` | pass | pass | pass | no states (static) | pass |
| `/timeline` | pass | pass | pass | no states (static) | pass |
| `/claims` | pass | pass | pass | no states (static) | pass |
| `/papers` | pass | pass | pass | no states (static) | pass |
| `/parents` | pass | pass | pass | no states (static) | pass |
| `/apply` | pass | pass | pass | fail (M3) | pass |
| `/help` | pass | pass | pass | fail (M3) | pass |
| `/parent` | pass | pass | pass | pass | pass |
| `/parent/example` | pass | pass | pass | pass | pass |
| `/parent/CODE` | pass | pass | pass | fail (M3) | private, not shared |
| `/no-such-page` | pass | pass | pass | no states (static) | error page |
| `/me` | fail (M7) | pass | pass | fail (M3) | private, not shared |
| `/me (applied)` | fail (M7) | pass | pass | fail (M3) | private, not shared |
| `/me (in the School)` | pass | pass | fail (M7) | fail (M3); empty not checked | private, not shared |
| `/me/write/question` | pass | pass | pass | fail (M3); empty not checked | private, not shared |
| `/me/files` | pass | pass | pass | fail (M3); empty not checked | private, not shared |
| `/me/paper` | pass | pass | pass | fail (M3) | private, not shared |
| `/group` | pass | pass | fail (M7) | fail (M3); empty not checked | private, not shared |

#### team.turon.one

| Page | Mobile 375 | Tablet 768 | Desktop 1440 | States | Preview cover |
|---|---|---|---|---|---|
| `/` | fail (M15) | pass | fail (M15) | pass | pass |
| `/roles` | pass | pass | fail (M7) | pass | pass |
| `/apply` | pass | pass | pass | fail (M3) | pass |
| `/apply (signed in)` | pass | pass | fail (M7) | fail (H6, M3) | private, not shared |
| `/apply (already applied)` | pass | pass | pass | fail (M3) | private, not shared |
| `/dashboard` | pass | pass | pass | pass | private, not shared |
| `/dashboard (team member)` | fail (M15) | pass | fail (M15) | pass | private, not shared |
| `/dashboard/letter` | pass | pass | pass | pass | private, not shared |
| `/verify/AUDITTEAM1` | pass | pass | pass | pass | fail (M16) |
| `/verify/NOPE` | pass | pass | pass | fail (M9) | fail (M16) |
| `/no-such-page` | pass | pass | pass | pass | error page |
| `/admin` | fail (M15) | pass | fail (M15) | fail (H1) | private, not shared |
| `/admin/form` | fail (M7) | pass | fail (M7) | fail (H1, M4) | private, not shared |
| `/admin/people` | fail (M15) | pass | fail (M15) | fail (H1, H2) | private, not shared |
| `/admin (no access)` | pass | pass | pass | pass | private, not shared |
| `/tasks` | pass | pass | pass | fail (M3) | pass |
| `/tasks (media head)` | pass | pass | pass | fail (M3) | private, not shared |
| `/tasks (team member)` | pass | pass | pass | fail (M3) | private, not shared |
| `/tasks/new` | pass | pass | pass | fail (M3, M9) | private, not shared |
| `/tasks/archive` | pass | pass | pass | fail (M3) | private, not shared |
| `/tasks/alerts` | pass | pass | pass | fail (M3) | private, not shared |
| `/tasks/people` | pass | pass | pass | fail (M3) | private, not shared |
| `/tasks/ID` | pass | pass | pass | fail (M3) | private, not shared |
| `/tasks/ID (approved)` | pass | pass | pass | fail (M3) | private, not shared |
| `/tasks/ID/edit` | pass | pass | pass | fail (M3) | private, not shared |
| `/tasks/ID/submit` | pass | pass | pass | fail (M3) | private, not shared |
| `/tasks/drive` | pass | pass | pass | fail (M3) | private, not shared |

#### admin.turon.one (owner)

| Page | Mobile 375 | Tablet 768 | Desktop 1440 | States | Preview cover |
|---|---|---|---|---|---|
| `/` | pass | pass | pass | fail (H1, M9) | private, not shared |
| `/today` | pass | pass | pass | fail (H1, H2) | private, not shared |
| `/app` | pass | pass | pass | fail (H1) | private, not shared |
| `/dashboard` | pass | pass | pass | fail (H1, M3) | private, not shared |
| `/committees` | fail (M15) | fail (M23) | fail (M15) | fail (H1, H2) | private, not shared |
| `/schedule` | fail (M15, M17) | fail (M17) | fail (M15, M17) | fail (H1, H2) | private, not shared |
| `/resources` | fail (M14, M23) | pass | fail (M14) | fail (H1, H2) | private, not shared |
| `/messages` | fail (M15) | pass | fail (M15) | fail (H1, H2) | private, not shared |
| `/telegram` | fail (H4, M7) | pass | pass | fail (H1, H2) | private, not shared |
| `/delegates` | fail (M15, M23) | fail (M23) | fail (M15) | fail (H1, H2, M21) | private, not shared |
| `/allocation` | fail (M15) | pass | fail (M15) | fail (H1, H2) | private, not shared |
| `/allocation?view=matrix` | pass | pass | pass | fail (H1, H2); empty not checked | private, not shared |
| `/chairs` | fail (M23) | pass | fail (M15) | fail (H1, H2) | private, not shared |
| `/volunteers` | fail (M23) | fail (M23) | fail (M15) | fail (H1, M3) | private, not shared |
| `/debate` | fail (M15) | pass | fail (M14, M15) | fail (H1, M2) | private, not shared |
| `/debate-day` | fail (M15) | pass | fail (M15) | fail (H1, M2) | private, not shared |
| `/debate-home` | pass | pass | pass | fail (H1) | private, not shared |
| `/debate-site` | fail (M15, M23) | pass | fail (M15) | fail (H1, M2) | private, not shared |
| `/judging` | fail (M15) | pass | fail (M15) | fail (H1, M2) | private, not shared |
| `/judging/print` | fail (M15, M23) | pass | fail (M15) | fail (H1, M6) | private, not shared |
| `/analytics` | fail (M15) | pass | fail (M15) | fail (H1, H2) | private, not shared |
| `/awards` | fail (M7, M15) | pass | fail (M15) | fail (H1, H2, M21) | private, not shared |
| `/certificates` | fail (M23) | pass | pass | fail (H1, H2) | private, not shared |
| `/content` | fail (M15, M23) | pass | fail (M15) | fail (H1, M2) | private, not shared |
| `/team/applications` | fail (M15) | pass | fail (M15) | fail (H1) | private, not shared |
| `/check-in` | pass | pass | pass | fail (H1, H2) | private, not shared |
| `/debate-check-in` | pass | pass | pass | fail (H1, H2); empty not checked | private, not shared |
| `/forms` | fail (M15, M23) | pass | fail (M15) | fail (H1) | private, not shared |
| `/accounts` | pass | pass | pass | fail (H1, M3); empty not checked | private, not shared |
| `/seasons` | fail (M15, M23) | pass | fail (M15) | fail (H1, M2) | private, not shared |
| `/activity` | pass | pass | pass | fail (H1, M2) | private, not shared |
| `/vibe/applications` | fail (M15) | pass | fail (M15) | fail (H1) | private, not shared |
| `/vibe/round` | fail (M5, M7) | fail (M5) | fail (H4, M5, M7) | fail (H1, M4) | private, not shared |
| `/vibe/check-in` | pass | pass | pass | fail (H1); empty not checked | private, not shared |
| `/vibe-site` | fail (M15, M23) | pass | fail (M15) | fail (H1, M2) | private, not shared |
| `/emails` | fail (M23) | pass | pass | fail (H1, M3) | private, not shared |
| `/launch` | fail (M15, M23) | pass | fail (M15) | fail (H1, M2) | private, not shared |
| `/research/applications` | fail (M15) | pass | fail (M15) | fail (H1, M3) | private, not shared |
| `/research/helpers` | pass | pass | pass | fail (H1, M3) | private, not shared |
| `/research/groups` | fail (M5) | fail (M5) | fail (M5) | fail (H1, M3) | private, not shared |
| `/research/weeks` | fail (H4) | fail (H4) | fail (H4) | fail (H1, M3) | private, not shared |
| `/research/round` | fail (M5) | fail (M5) | fail (H4, M5, M7) | fail (H1, M3, M4) | private, not shared |

### Windows, menus, forms, emails and the Android app

| What | Checked | Result |
|---|---|---|
| Hub section dial and menu | keys, address, Back, phone and desktop | pass |
| MUN, Debate and Vibe phone menus | open, Escape, links | pass |
| MUN desktop dropdown menus | hover, keyboard | pass (L9) |
| Admin phone menu ("More") | focus, Escape | fail (M12) |
| Admin phone tab bar and its list sheet | focus, Escape | pass |
| Applicant windows: delegates, chairs, volunteers; merge window; Add Chair | focus, Escape, name | fail (H5) |
| Phone view of an applicant | Back closes it and keeps the list | pass |
| Role panel on `/roles`, "View as", confirm boxes, projector view | focus, Escape, name | pass |
| QR camera window | opens, "No camera found", Escape | pass (focus stays behind: L10) |
| Add Resource, Committee and Event forms | open, focus | fail (M25; L10) |
| Contact, delegate, chair, volunteer, Research apply and help forms | empty, wrong, double click | pass; contact fails M10 |
| Team and Vibe application forms | empty | fail (H6) |
| Sign-in, sign-up, Debate registration, new media task | empty, wrong password | fail (M9) |
| Messages that pop up (toasts) | success and error | pass; wording M3 |
| 17 emails | text, links and layout in a browser | fail (H7; L17); not opened in a real mail app |
| Android app, 14 screens in light and dark | in a browser at 375 px | fail (M26) |
| "Coming soon" state of a hidden project | hub and project address, phone and desktop | pass, no name shown |

## 3. Issues

### Critical

None found.

### High

**H1. When the server fails, signed-in people are told they have no application or no access**
- **Pages:** `/dashboard`, `/dashboard/application`, `/committee`, `/messages`; every page of admin.turon.one, chair.turon.one and team.turon.one/admin
- **What happens:** an accepted delegate sees "You haven't applied yet" with an Apply button. An owner is sent to sign-in with "This account has no admin access. Ask an owner to add it." A chair sees "This account isn't set up as a chair".
- **Where:** `pages/dashboard/Overview.tsx:28` (the error is ignored) and `:76-83`; `lib/program.ts:165-171` (an error becomes "no memberships"); `pages/admin/AdminLogin.tsx:14`; `components/chair/ChairRoute.tsx:36-40`; `components/team/TeamAdminGate.tsx:40`
- **Evidence:** [delegate, normal and failing](ui-audit/H1-delegate-told-not-applied.jpg), [owner](ui-audit/H1-owner-told-no-access.jpg)
- **Fix:** tell "failed" apart from "nothing there". On failure keep the person where they are and show "Couldn't load. Try again".

**H2. Admin pages look empty when they failed to load**
- **Pages:** `/today`, `/delegates`, `/committees`, `/allocation`, `/chairs`, `/analytics`, `/awards`, `/certificates`, `/check-in`, `/debate-check-in`, `/schedule`, `/resources`, `/messages`, `/telegram`, team `/admin/people`
- **What happens:** Today's headline says "Nothing is waiting." while every row below says "couldn't load". Delegates says "No delegate applications yet this season" and "Everyone has been emailed". Awards says "Not selected yet" with Lock and Publish still active. A message pops up for a few seconds, then only the wrong text stays.
- **Where:** `pages/admin/Today.tsx:70-75`; `pages/admin/Delegates.tsx:117-121`; `components/admin/DecisionEmailPanel.tsx:94`; `pages/admin/AdminAwards.tsx:27-35`; `components/admin/committees/hooks/useCommitteeData.ts:50`; the same pattern on the others
- **Evidence:** [Today](ui-audit/H2-today-nothing-waiting.jpg), [Delegates](ui-audit/H2-delegates-looks-empty.jpg), [Awards](ui-audit/H2-awards-looks-empty.jpg)
- **Fix:** one shared "couldn't load" box with Try again in place of the list, and buttons that act on the list switched off.

**H3. A registered debater sees a blank registration form when loading fails**
- **Page:** debat.turon.one/register
- **What happens:** someone already accepted gets an empty form with an active Submit button and the text "Registration is not available yet".
- **Where:** `pages/debate/DebateRegister.tsx:109-120`
- **Evidence:** [normal and failing](ui-audit/H3-debate-blank-form.jpg)
- **Fix:** on failure show only "Couldn't load your registration. Try again". What happens if someone submits that blank form is unconfirmed.

**H4. Admin pages scroll into a large empty dark area**
- **Pages:** `/research/weeks` (all sizes), `/telegram` (phone), `/vibe/round` and `/research/round` while the questions can still be edited (desktop)
- **What happens:** on a phone, `/research/weeks` is 4,190 px tall in an 812 px window. Below the panel there is only dark blue.
- **Where:** labels hidden with `sr-only` escape the scrolling area: `pages/admin/ResearchWeeks.tsx:69,81`, `pages/admin/Telegram.tsx:292,298,379`, `pages/admin/ProgramRound.tsx:60,339`. The area itself is `components/admin/AdminLayout.tsx:446`.
- **Evidence:** [weeks, phone and desktop](ui-audit/H4-dark-area-weeks.jpg), [round](ui-audit/H4-dark-area-round.jpg)
- **Fix:** add `relative` to that `<main>`.

**H5. Applicant windows don't work with a keyboard or screen reader**
- **Where:** `components/admin/ApplicationManagementModal.tsx:216`, `VolunteerApplicationModal.tsx:94`, `MergeDemographicsModal.tsx:110`, Add Chair in `pages/admin/ChairManagement.tsx`
- **What happens:** none is announced as a window, focus stays on the page behind, and Tab walks through hidden buttons. Escape does nothing in three of the four; it works for delegates and chairs.
- **Evidence:** [delegate window](ui-audit/H5-applicant-window.jpg); keyboard test
- **Fix:** one shared window component. `components/admin/ConfirmDialog.tsx` already does this correctly.

**H6. Team and Vibe application forms show one problem at a time, far from the field**
- **Pages:** team.turon.one/apply, vibe.turon.one/apply
- **What happens:** an empty form says only "Please enter a phone number we can call." above the Send button. No field is marked, focus stays on the button, and the phone field is several screens up. The next problem appears after the next try.
- **Where:** `components/program/ProgramApply.tsx:50-54` (returns only the first problem) and `:251`
- **Evidence:** [team](ui-audit/H6-team-apply-one-error.jpg), [Vibe](ui-audit/H6-vibe-apply-one-error.jpg), [the contact form, which does it right](ui-audit/H6-good-example-contact.jpg)
- **Fix:** use the same pattern as the contact and MUN forms: all problems beside their fields, focus on the first.

**H7. The Research acceptance email leaves out that the student must act**
- **What happens:** the email says "you got a place… We will email the schedule and details closer to the date." The student actually has to confirm by a date and get a parent's permission, which only `/me` says. The page itself says places open up "when people don't confirm".
- **Where:** `lib/emailTexts.ts:42` (one text shared by Vibe, Research and team)
- **Fix:** give Research its own text: "Confirm your place on your page by the date shown there". Owners can also change it today in Admin → Website text → Emails.

### Medium

| # | Page | What's wrong | Where and evidence | Suggested fix |
|---|---|---|---|---|
| M1 | MUN home, `/committees`, `/schedule` | While loading and after a failure, four built-in committees are shown as if real. The schedule says "Showing sample schedule" above "The schedule isn't out yet". | `hooks/useCommittees.ts:19,80,88`; `pages/Schedule.tsx:55`. [Shot](ui-audit/M1-schedule-sample-toast.jpg) | Show a loading state, then "couldn't load". Remove the sample wording. |
| M2 | Admin `/debate`, `/debate-day`, `/debate-site`, `/content`, `/launch`, `/vibe-site`, `/activity`, `/seasons`, `/judging` | Any failure says "aren't set up yet. Run supabase/migrations/….sql first". That is wrong and means nothing to an admin. | `DebateRegistrations.tsx:255`, `DebateDay.tsx:212`, `SiteContent.tsx:131`, `Seasons.tsx:121`, `ActivityLog.tsx:93` (all in `pages/admin/`). [Shot](ui-audit/M2-run-migration-message.jpg) | "Couldn't load. Try again." |
| M3 | Vibe and team apply, Research app pages, media tasks, `/dashboard/history`, `/certificates`, several admin pages | Raw server text is shown to people. Vibe and team apply have no Try again. | `components/program/ProgramApply.tsx:72,97`; `pages/dashboard/MyHistory.tsx:58`; `lib/program.ts:276`; `lib/plainError.ts` | Turn unknown server errors into one plain sentence, with Try again. |
| M4 | Admin `/research/round`, `/vibe/round`, team `/admin/form` | "Could not load the round", but "Start a new round" still works and the Vibe status is shown as if it were real. | `pages/admin/ProgramRound.tsx:414`. [Shot](ui-audit/M4-round-failed-new-round.jpg) | Hide those boxes until the round has loaded. |
| M5 | Admin in dark mode | The Save bar is a white block with a washed-out button. The group leaders' link is dark blue on black (contrast 1.59). Some fields and menus are plain grey. | `ProgramRound.tsx:372`; `ResearchGroups.tsx:99`; `styles/admin-dark.css:26,63`. [Bar](ui-audit/M5-dark-save-bar.jpg), [link](ui-audit/M5-dark-link.jpg) | Add `bg-white/95`, link and field colours to the dark theme. |
| M6 | Admin `/judging/print` | The error is dark red on dark blue and hardly readable. | `pages/admin/JudgingPrint.tsx:22`. [Shot](ui-audit/M6-judging-print-error.jpg) | White background and Try again. |
| M7 | Debate `/register` (0.50), certificate pages (0.23), admin rounds (0.22–0.37), MUN `/awards`, `/schedule`, team and Vibe apply, `/roles`, Research `/me` and `/group`, admin `/telegram` | Content jumps while loading, mostly the footer. Google's limit is 0.10. | Short loading areas, e.g. `pages/debate/DebateRegister.tsx`, `pages/Verify.tsx`, `pages/admin/ProgramRound.tsx` | Give loading areas the height of the page. |
| M8 | MUN `/register`, home | "Applications… are not open yet" and "Applications open soon" show before the site knows. | `pages/RegistrationSelection.tsx:16-19`; `components/Hero.tsx:38`. [Shot](ui-audit/M8-register-loading.jpg) | Say nothing about open or closed until loaded. |
| M9 | MUN sign-in and sign-up, admin sign-in, Debate `/register`, new media task, team `/verify` | These rely on browser bubbles or one line at the bottom. A wrong password gives "Invalid login credentials". An empty code on `/verify` does nothing. | `pages/Login.tsx:89`; `components/admin/PanelSignIn.tsx`; `pages/debate/DebateRegister.tsx:69`; `pages/media/MediaTaskForm.tsx:49`; `pages/team/TeamVerify.tsx:88` | Same field messages everywhere. The Android app already has a good sentence for a wrong password. |
| M10 | MUN `/contact` on a phone | After sending, the screen stays at the footer; the "sent" message is out of sight above. | `pages/Contact.tsx:67`; `hooks/useContactForm.ts:25` | Move focus and the view to the message. |
| M11 | Dashboard, offline | Opening a tab that wasn't visited before ends on the browser's "no internet" page. | `main.tsx:12-24` reloads even while offline | Don't reload offline; show a short note. |
| M12 | Admin on a phone | The "More" menu doesn't take focus or close with Escape. While closed, its hidden links still get focus. | `components/admin/AdminLayout.tsx:249-258` | Make it `inert` while closed; add focus and Escape. |
| M13 | MUN home FAQ | Screen readers aren't told whether an answer is open. | `components/FAQSection.tsx:36` | Add `aria-expanded`. |
| M14 | Admin `/resources`, `/debate`; `/dashboard/committee` | Edit and Delete buttons and tick boxes have no name; one tab has a wrong attribute. The scanner rates these critical. | `components/admin/resources/ResourceList.tsx:80,86`; `pages/admin/DebateRegistrations.tsx:354,370`; `pages/dashboard/MyCommittee.tsx:251-252` | Add `aria-label`s; remove `aria-pressed`. |
| M15 | 24 admin and team-admin pages, team home and dashboard | Light grey text is too pale (2.5; the minimum is 4.5). Also `/forms` green button (2.3), Accept & Assign (3.3), Delete (3.6). | `text-gray-400` in 48 admin files | Change the shared grey and the three button colours once. |
| M16 | Certificate and service-record links (MUN, Debate, Team) | When shared, a `/verify/CODE` link shows the home page's title, text and address. | `middleware.js:210` matches only the exact address `/verify` | Use the existing "Verify" page head for `/verify/CODE` too. |
| M17 | MUN `/schedule`, home agenda, chair and admin schedule | On a phone the time runs under the "Required" label. Times show seconds ("09:00:00") and dates are American ("March 20, 2027"). | `hooks/useSchedule.ts:81`; `pages/Schedule.tsx:173-191`; `pages/admin/AdminSchedule.tsx:380`. [Shot](ui-audit/M17-schedule-phone.jpg) | One shared time format: "09:00–10:00", "20 March 2027". |
| M18 | Hub and MUN share images | Six photo covers are PNGs of 740 KB to 1 MB. Some chat apps may skip images that big (unconfirmed). | `scripts/share-cards.mjs` | Save photo covers as JPEG, about 150 KB. |
| M19 | Installing a site to the home screen; browser icons | Team, chair and Vibe install as "TuronMUN". The manifest lists two screenshots and `browserconfig.xml` three icons that don't exist. `favicon.ico` is really a JPEG. | `apps/mun/public/manifest.json:2,34-42`; `browserconfig.xml`; `components/seo/Seo.tsx:90-96` | One manifest per site; remove the dead entries; make a real icon file. |
| M20 | `/dashboard` | "The conference date will be announced soon" while dated events are listed. "Apply" shows while applications are closed. | `pages/dashboard/Overview.tsx:68-73,79` | Use the schedule's date; use the shared `ApplyButton`. |
| M21 | Admin `/awards`, `/delegates` with no data | "Lock awards" and "Publish to website" work with no winners. "Everyone has been emailed" shows with no applicants. | `pages/admin/AdminAwards.tsx:105-112`; `components/admin/DecisionEmailPanel.tsx:94` | Switch off with a reason; say "Nobody to email yet". |
| M22 | mun.turon.one, hidden message | A key sequence opens a personal message to a named private person, on a public site. It can't be closed with Escape. Ctrl/Cmd + ? opens nothing and leaves the page half-locked. | `components/easter-egg/SecretMessage.tsx`; `App.tsx:239-246,302,574`; text at `content/sections.ts:301`. No screenshot, because it shows the name. | Remove it, or make the text general and fix Escape. |
| M23 | Admin on a phone and tablet; dashboard and chair tabs | Tables are cut at the edge with no sign that they scroll. The last tab is cut, and on `/launch` the current tab is off-screen. | `components/admin/AdminLayout.tsx:420`; `pages/admin/Seasons.tsx`, `Certificates.tsx`; `ResourceList.tsx`. [Shot](ui-audit/M23-phone-tables.jpg) | Scroll the current tab into view; cards on phones, as on Delegates; a fade at the edge. |
| M24 | MUN `/register`, Observer card | Its link goes to a Google form that is closed. It isn't shown while applications are closed. | `content/sections.ts:229` | New link before applications open. |
| M25 | Admin → Add Committee | The bar with Create Committee covers the "Number of delegate seats" field. | `components/admin/committees/CommitteeForm.tsx:571`. [Shot](ui-audit/M25-committee-form.jpg) | Leave space under the form. |
| M26 | Android app, Applications | With a long list, the status filters (Pending, All, Accepted) are squeezed to half height. Seen in the browser build; unconfirmed on a phone, but the same rule applies there. | `apps/admin-app/src/Applications.tsx:29`. [Shot](ui-audit/M26-android-filter-row.jpg) | Add `flexShrink: 0`. |

### Low

| # | What's wrong | Where |
|---|---|---|
| L1 | Light pages load behind a full dark screen; on `/register/delegate` the spinner is almost invisible. [Shot](ui-audit/L1-dark-loading.jpg) | `components/chair/ChairRoute.tsx:63-66`, `components/admin/AdminRoute.tsx:33,74`, `App.tsx:175` |
| L2 | `/register/delegate` promises "Five short pages" but has six steps, and lacks the "Back to Registration" link the other two forms have. | `components/registration/RegistrationContent.tsx:69` |
| L3 | Sign-in pages use different buttons and words ("Sign in with Google" / "Continue with Google"). [Shot](ui-audit/L3-sign-in-styles.jpg) | `pages/Login.tsx:212`, `components/admin/PanelSignIn.tsx:124` |
| L4 | "Page not found" on Debate, Vibe and Team has no logo, header or site font. The MUN one starts too close under the menu. Unknown addresses answer 200 with the home page as the main address (hidden from Google only once loaded). [Shot](ui-audit/L4-not-found-pages.jpg) | `components/SiteNotFound.tsx`, `pages/NotFound.tsx` |
| L5 | `/register`: the three Apply buttons sit at different heights. [Shot](ui-audit/L5-register-buttons.jpg) | `pages/RegistrationSelection.tsx:74` |
| L6 | Season pages: photos are 1,200–1,600 px wide but shown at 324 px; share links have their own title but the general picture; the bottom of "g" is cut in one Season 1 and CAMU heading; ten moving icons are always hidden behind the menu bar. | `pages/seasons/Season1.tsx:74-92,264`, `SeasonCAMU.tsx:268`, `SeasonTemplate.tsx:211` |
| L7 | Committee cards show an empty blue label when there is no abbreviation. A committee without a picture gets the UN General Assembly logo. | `components/CommitteeCard.tsx:57`, `hooks/useCommittees.ts:68` |
| L8 | Small text slips: "1 delegates"; "pending" and "paid" in small letters; "Fergana Presidential school"; "Write the Question"; dangling "·" when a detail is missing; mixed date formats; "To register for Turon Debate" on the certificates sign-in; "Tap a role" on a computer; "No accepted delegates yet" when fees are zero but delegates are accepted. | `pages/admin/AdminAwards.tsx`, `pages/research/SchoolHome.tsx:68-69`, `pages/debate/DebateLogin.tsx:75`, `pages/team/TeamRoles.tsx:317`, `components/admin/DashboardStats.tsx:217` |
| L9 | MUN dropdown menus say each label twice. Season pages have two tab stops on "Apply Now". | `components/navbar/NavbarDesktop.tsx:193` |
| L10 | Focus isn't moved into the QR window or the Add Resource, Committee and Event forms. The Resource form's close button is a bin icon. | `components/admin/resources/ResourceForm.tsx:161` |
| L11 | Smaller accessibility points: no "skip to content" on team, admin, the privacy page and Vibe apply; heading levels skipped on 15 pages; the team logo's spoken name differs from its text (12 pages); links marked only by colour on 4 pages; small tick boxes (13–16 px) on phones. | `components/team/TeamShell.tsx:45`, `pages/admin/Telegram.tsx` |
| L12 | Page heads: team `/tasks` has an old cover and no Twitter title; chair pages have two sets of share tags; four kinds of page have two `robots` tags; `/dashboard` and `/reset-password` name the home page as their main address. Research's sitemap has no `/papers`. | `apps/mun/scripts/host-meta.mjs:36-57`, `components/admin/AdminLayout.tsx:444`, `apps/research/sitemap.xml` |
| L13 | The Chrome console warns about an outdated privacy setting (`interest-cohort`). | `vercel.json:109,152,230` |
| L14 | Shared admin pages (Telegram, Website text) say "TuronMUN · Season 8" at the top. Round editors use "your computer's time zone" while everything else is Tashkent time. | `components/admin/AdminLayout.tsx:78-96`, `pages/admin/ProgramRound.tsx:306` |
| L15 | Pages an admin may not open, and unknown admin addresses, go to another page without a word. A chair on admin.turon.one gets no explanation. | `components/admin/AdminRoute.tsx` |
| L16 | Browser-style confirm boxes in five files instead of the site's own. | `ProgramApply.tsx:421,426`, `ChairApplication.tsx:265`, `VolunteerApplication.tsx:223`, `Registration.tsx:413`, `dashboard/chair/Announcements.tsx:94` |
| L17 | Emails: "you got a place at Turon team" should be "in the Turon team". They don't set a screen width, so they may look tiny in some phone mail apps (unconfirmed). | `lib/emailTexts.ts:42-44`, `lib/email.ts:104` |
| L18 | Unused parts: `CountdownTimer`, `FeatureCard`, `admin/CheckInRoute`, `dashboard/CheckInPass`, `lib/committeePrefs.ts`, the `react-confetti` package and about 730 KB of unused public pictures. | `components/`, `apps/mun/public/` |

### Visible to the public that you may not want

- No keys or passwords were found in the public code. The one database key there is the public one, as intended.
- A contact phone number is in the MUN footer (`content/sections.ts:33`), and the footer credit links to a personal Telegram account (`:40`). Please confirm both are meant to be public.
- The name of the hidden project is in the site's public code (already noted in `CLAUDE.md`).
- The hidden personal message: M22.

## 4. Fix once in a shared place

| Shared fix | Solves |
|---|---|
| One "couldn't load, try again" box, and data code that keeps "failed" apart from "empty" | H1, H2, H3, M1, M2, M3, M4, M6 |
| `relative` on the admin scrolling area (one word) | H4 |
| One window component with focus, name and Escape | H5, M12, L10, L16 |
| One form pattern: problems beside fields, focus on the first | H6, M9 |
| Loading areas as tall as the page, on the page's own background | M7, L1 |
| The shared grey and button colours; dark-theme colours for fields and links | M5, M15 |
| One date and time format | M17, part of L8 |
| One tab bar that scrolls to the current tab | M23 |
| One "page not found" with each site's header | L4 |

## 5. Matters of taste

These are not bugs.

- The admin panel uses two blues for main buttons (the soft panel blue and Turon blue).
- MUN and chair share images use the older, darker navy, and the chair application cover is a stylised brand photo.
- "Explore Season…" buttons get darker down the past conferences page.
- `/resources` and the season heroes have a lot of empty space.
- The team list in admin shows blank circles for people without a photo; initials would help.
- Debate offers "Parents" as a side to choose (`content/sections.ts:347`). Is that on purpose?

## 6. Not checked, and why

| Not checked | Why |
|---|---|
| Google sign-in, scanning a QR code with a camera, notifications arriving | They need real accounts and a real phone |
| Google Drive uploads and the Telegram login screen beyond "couldn't connect" | Those server functions don't run in the local copy |
| Emails in Gmail, Apple Mail and others | Nothing was sent; only the layout was opened in a browser |
| The Android app on a phone | Checked in its browser version; its "no connection" screen couldn't be tested there |
| How Telegram and WhatsApp show the covers | Nothing was posted |
| Signed-in pages on the live sites | Local copy only, to keep real people's data out |
| Double click on Add Resource | The test didn't finish |
| Instagram links | Instagram blocks automatic checks |
| Empty state on 14 pages | Marked in the table |
| Safari and Firefox | Only Chromium was used |
