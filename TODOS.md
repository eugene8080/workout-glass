# TODOS

Updated: 2026-12-10 (UTC).

## v1.1.1: every set of the exercise on the glasses (opened 2026-12-10 UTC)

From the developer's G2 test of 1.1.0: "on the G2, you cannot see your previous reps, only your current one."

### Done (2026-12-10)

- [x] Set list on the glasses: one line per set of the current exercise, in the left column.
  - Markers: `-` done, `/` current, `o` still to do.
  - Form (the developer's choice): `- 5 x 60kg`, with a plain ASCII `x` and no space before the unit.
    One-sided: `- L 10 x 20kg`. Bodyweight: `- 5 reps` ("reps" fits, so it is kept). Timed hold: `- 30 s`.
  - Done sets show what was logged. The current and later sets show the target or prefill that the phone
    page's boxes show.
  - During a rest, the set just ticked is `-` and the next set is `/`.
  - Units as logged (kg or lb).
  - Set order: the order the sets are done (left and right interleaved, as on the phone).
- [x] Layout: the list sits in the bottom-left corner and grows upward. Its last line is level with the
  bottom-right corner's last line, so with 4 sets it takes the bottom 4 line slots.
  - It can grow to just under the top-left lines: x 8-144, y 83-272, 7 lines at the G2 font's 27 px line
    pitch (measured in the simulator framebuffer). Nothing enters the clear centre (x 144-432, y 72-216).
  - 2026-12-10: the developer chose these short lines with the centre clear. The rejected option was a wider
    list reaching 56 px into the centre.
  - After his first look (a top-aligned list: "too high. sets are supposed to be in the left bottom corner!")
    the list was anchored to the bottom.
  - More than 7 sets: a window of 6 sets that always holds the current set and the set before it when there
    is one, then `+N more` for the sets left out.
  - A line too wide for the 136 px column drops its unit, and only then (tested: every realistic line fits).
    No unsided set of up to 12 reps under 100 loses it. Cases that do drop it: loads of 100 and more
    (`/ R 12 x 102.5`); a few one-sided lines with half-kilo loads or 20+ reps (`o R 10 x 99.5`).
- [x] Gym clock: moved from the bottom-left corner to its own line right under the rest timer, top right
  (x 432-568, y 72-99, right-aligned). It is visible during rests.
- [x] Checks: `npm run build`; `npm test` (48, with set-list tests); `npm run test:phone`;
  `npm run test:simulator` (store screenshots redone, right 8 px clear; `store/screenshots/03-rest.png` is
  his example, 4 sets on set 3/4); `npm run pack`: `.local/workout-glass-1.1.1.ehpk`, 2,171,961 bytes,
  SHA-256 `1db5245db0385cce33bb15a717f6b37a23ae9ed1cdfbfb0c83c7f255942692f4`.
- [x] 2026-12-10 18:16 UTC: beta 1.1.1 on Even Hub (the developer asked for the change while testing 1.1.0).
  Readback: build id 194911, version 1.1.1, 2,171,961 bytes, channel beta, status Private; 1.1.0 (194867)
  has no channel now. The SHA-256 matched `1db5245d…942692f4` immediately before the upload.
- [ ] Test 1.1.1 on G2. Waits on: the developer.

## v1.1.0: a port of the developer's own workout app (opened 2026-12-10 UTC)

### Why 1.0.0 was replaced

- 2026-12-10: 1.0.0 (below) was built from scratch, with its own phone pages and glasses screens. The developer
  installed the beta on G2 the same day and rejected it: it lacked many features of his own workout app and
  did not look like it. He had expected a port of that app, made public.
- 1.1.0 is that port: the phone pages, their look and behaviour come from his app (its gym features only), the glasses screens from his Workout Glass 0.2.1, and the storage is on the phone (no account,
  no server, `"permissions": []`). 1.0.0's phone and glasses code was deleted; its Even Hub plumbing (pack,
  icon, input mapping, check scripts) was reused.
- Later (after the contest): fold this build into the developer's private app repo as a second build target,
  so there is one codebase. Plan written 2026-12-10, kept outside this repo.

### Done (2026-12-10)

- [x] Port: Week (8-week calendar, date picker, week arrows), day (workout for this day, saved or pasted plan,
  "Back to ..."), exercise (photo or line drawing, form-video link, how-to, last time, prefill, kg/lb, bar and
  plates, sides, add/remove sets, tick, rest timers per side, timed holds, pain 0-10), Workouts (one box per
  workout, weekday, copy, use today, delete, add, edit all as text), Progress (stats, All lifts chart, body
  weight, left vs right, history), Settings (unit, rest, pain limit, appearance, glasses help, CSV, backup).
- [x] Storage on the phone: `src/storage/` (Even SDK `setLocalStorage`, one month of sessions per key, schema 1,
  restore switches a generation in one write, writes queued and retried). Backup: download, copy, restore from
  file or pasted text with full validation (also reads the original app's backup file).
- [x] Glasses: 0.2.1 corner layout and right-edge inset, fed in process; press, swipe, root double press
  (`shutDownPageContainer(1)`), rest-day workout picker.
- [x] Checks: `npm run build`, `npm test` (43), `npm run test:phone` (390 px, light and dark, approved proxy,
  exit IP checked), `npm run test:simulator` (full glasses run), look comparison with the original (light),
  `npm run pack`: `.local/workout-glass-1.1.0.ehpk`, 2,171,232 bytes, SHA-256
  `62d561735396a0434b5d74ffa1b4dbab978186b7d62674d27157aa0d1ef43512`.

### Differences from the original app (each on purpose)

- One program instead of the original's three sections: one hexagon per day on the Week calendar, and
  tapping a day opens it directly (the original opened a dialog to choose one of three workouts).
- Left out as personal, non-gym features: the original's training phases, Tests page, daily check-ins, cuff
  setting, distance logging, safety notes, related settings and how-to guides, and its exercise-name table;
  its program is replaced by three invented routines.
- Left out as server features: sign-in, sync, the account section, glasses tokens; a "Your data" section says
  where the data is and that uninstalling deletes it.
- Pain limit moved to Settings (the original set it on its Tests page).
- Uploaded custom photos and image links are left out: the SDK publishes no storage size limit and image
  links would be network requests. Built-in photos, line drawings and the YouTube link stay.
- No YouTube thumbnail on the form-video link (it would be a network request).
- Fonts are bundled (same families) instead of loaded from Google Fonts.
- Backup adds "Copy backup" and "Restore from pasted text", and every export shows its text, because the Even
  app's WebView may not save downloads.
- The first ticked set starts the gym clock, so rest timers show on the glasses without pressing Start gym.
- After a tick the glasses move to the next set to do (the original kept showing the ticked set).
- Opening an exercise page puts that exercise on the glasses; glasses gestures act through the same code as
  the phone's tick and Start buttons and redraw the phone page.
- Timers still running when the app is closed are cancelled on the next start, as in the original.
- The per-exercise charts listed in the brief are not in the original's current Progress page (it removed
  them), so they are not in the port either.
- Brand reads "Workout Glass" (the original: "Workouts").

### Skipped (not needed to submit; do later)

- [ ] README polish beyond a correct summary.
- [ ] Dark-mode pairs in the look comparison (light only was run; the phone check covers dark).
- [ ] A hexagon store icon: the Even Hub icon stays 1.0.0's 24 × 24 dumbbell; the app's launch screen uses
  the hexagon.
- [ ] Measure the Even app's real per-value storage limit on a phone (none is published; the app caps a value
  at 400,000 characters and splits history by month).

### Open

- [ ] Beta test on the developer's G2. Waits on: the developer, after the coordinator uploads 1.1.0. Check:
  phone locked, glasses only: pick a workout on a rest day, tick sets, skip a rest, a timed hold, swipe
  between exercises, double press exit; then the phone page shows the same sets.
- [x] 2026-12-10 ~17:50 UTC: beta 1.1.0 on Even Hub, with the developer's OK ("submit today").
  - Commands: `evenhub upload` with a changelog, then `promote 1.1.0 --to beta`. The tester list is unchanged
    (one tester, status Active).
  - Readback: build id 194867, version 1.1.0, 2,171,232 bytes, channel beta, status Private. The 1.0.0 build
    (194514) has no channel now.
  - The package's SHA-256 matched `62d56173…ef43512` immediately before the upload.
- [ ] Submit in the Dev Portal: Store listing → Publish to hub → build 1.1.1 (the newest tested beta) → Add to submission → track
  Routines; text from `store/listing.md`, screenshots from `store/screenshots/`. Then press Publish to Even Hub
  after approval, before 2026-12-20 16:00 UTC. The contest needs only this entry, not the source code. Waits
  on: the developer, after the G2 test.
- [ ] After the submission: move this code into the developer's main (private) source repo as a second build,
  and make this repo a generated mirror of it, so only one codebase is maintained. Not started.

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
