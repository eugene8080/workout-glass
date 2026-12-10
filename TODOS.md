# TODOS

Updated: 2026-12-10 (UTC).

## v1.0.0 for the Even Hub "Daily Utility" contest, track Routines (opened 2026-12-10 UTC)

Deadline: published on Even Hub before 2026-12-20 16:00 UTC. Review takes 2 or more days, so submit by about
2026-12-16.

### Done

- [x] 2026-12-10: standalone app built on branch `eugene8080/standalone-v1` (PR to `main`). Package
  `com.eugene8080.workoutglass`, name `Workout Glass`, version 1.0.0, SDK 0.0.16, `"permissions": []`.
  - Glasses: home (today's routine, swipe to change, double press = `shutDownPageContainer(1)`), set, rest with
    large digits, GO, menu (Resume / End workout / Close app), long-press "log actual reps", finish.
  - Phone: routines editor, three starter routines, paste a routine as text, week plan, history with set edits,
    last time, weekly target and streak, backup copy/download, validated restore, settings, footer.
  - Checks: `npm test` (unit tests), `npm run test:phone` (390 px, light and dark), `npm run test:simulator`
    (glasses flow, store screenshots), `npm run icon`, `npm run pack`.
- [x] 2026-12-10: store material in `store/listing.md`, `store/icon/`, `store/screenshots/` (synthetic data).
- [x] 2026-12-10 14:55 UTC: beta 1.0.0 on Even Hub, with Eugene's OK given in chat the same day.
  - Commands: `evenhub` CLI 0.2.0, account role Developer.
    - `create` with `--icon store/icon/icon-24.png`, the tagline and `--description-file store/description.txt`.
    - `promote 1.0.0 --to beta`.
    - `testers add` for Eugene's Even account, the only tester.
  - Readback: build id 194514, version 1.0.0, 93,916 bytes, channel beta, status Private. Tester status Invited.
  - The local package `.local/workout-glass-1.0.0.ehpk` has SHA-256
    `db30b2d971dc58df0171c493b81e983f2a040652b0942ed84fa1a34742202b52`. It was checked immediately before the
    upload.
  - The build has no changelog text.
  - Not done: the public channel, review submission and contest entry. These are Eugene's steps in the Dev
    Portal.

### Open

- [ ] Beta test on Eugene's G2 (installed beta, not QR). Waits on: Eugene. First he accepts the tester
  invitation; the beta then shows in the Even app under Me > Beta tester. Check:
  1. Phone locked, Even app in the background: start a workout from the glasses, do two sets with a 60 s rest;
     the countdown runs and GO appears. Then lock for 5 minutes and check the app is still where it was.
  2. The large rest digits update every second on hardware (they are a 208 × 64 image sent once a second;
     after 3 failed sends the app falls back to a text countdown).
  3. Text near the right edge is not clipped (0.2.x inset kept: nothing drawn in the last 8 px).
  4. Double press on the home screen shows the system exit dialog, and the phone page closes after exit.
  5. Long press on a set opens "Log actual" (the OS may keep tap-then-long-press for its own menu).
  6. The R1 ring gives the same gestures.
  7. Close the app mid-rest from the menu, reopen: the workout resumes with the same end time.
- [ ] Dev Portal listing: name, tagline, description, Routines text, privacy, permissions (none), screenshots,
  icon. Open question: the review checklist asks for an icon *foreground and background*; the CLI takes one
  24 × 24 PNG. `evenhub create` accepted that PNG as the icon (2026-12-10). Check the portal's icon fields
  before submitting. Waits on: Eugene.
- [x] 2026-12-10: this GitHub repo was made public. Before that, the coordinator scanned the tracked files, all
  commit messages, the PR titles, bodies and comments, and the remote branches. The scan covered emails, local
  paths, private hostnames and IPs, and health terms. It found nothing.
- [ ] After Even Hub publishes 1.0.0: add the store link to `README.md`, and attach the published `.ehpk` to a
  GitHub release `v1.0.0`. Betas stay off GitHub. Waits on: Even's approval and Eugene's Publish.
- [ ] Eugene submits in the Dev Portal by about 2026-12-16, then publishes after approval.

### Defaults chosen in v1.0.0 (2026-12-10; change if wrong)

- "Each side" exercises: left then right with no rest between, then the exercise's rest.
- Timed holds: press logs the target seconds; there is no hold countdown on the glasses.
- First run: copies of "Full body A" and "Full body B", planned Monday, Wednesday (B) and Friday, so the glasses
  can run a workout before any setup. The user can edit or delete them.
- Weeks start on Monday, in the phone's time zone. The streak counts consecutive weeks on target, including
  this week once it reaches the target.
- A workout left idle for more than 30 minutes stops its clock at the last activity when it is ended.
- The workout menu has "Close app" (calls `shutDownPageContainer(1)`, the pattern the review guide cites for
  Chess). The workout is kept and resumes on the next launch.
- Uninstall: the listing says uninstalling removes the data, based on the Even Hub FAQ (app storage is per
  package and cleared on uninstall). Not tested on a phone.

### Not in v1.0.0

- No hold countdown, no supersets or circuits, no rest-pause or drop-set logic.
- English only.
- No phone notifications or Dashboard widget.
