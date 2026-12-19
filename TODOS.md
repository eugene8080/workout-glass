# TODOS

Updated: 2026-12-19 (UTC).

## Offline exercise video and current-day gym display — 2026-12-19 UTC

- Matching exercise cards have six bundled demonstrations. Each opens muted with a phone Unmute control, and the G2 shows monochrome playback with captions.
- Older workouts remain available on the phone. Only today's workout can drive the G2 and its gym clock.
- When there is no workout today, the G2 shows Workout Glass until the wearer swipes to browse saved routines or loads one on the phone.

## Saved workout paste and video return — 2026-12-19 UTC

- Paste a full AI reply in the saved workout editor. Use its first line as the name and preserve the exercise lines.
- Read older saved workouts with a pasted title in the exercise list without rendering that title as an exercise.
- Focus the exercise box on Add workout and make manual renaming optional.
- In Even, show a copyable YouTube link with Back to workout so the exercise page stays open.
- Even Hub beta readback on 2026-12-19 UTC verified v1.1.15 on beta and v1.1.9 on public. The 3,083,467-byte download matched local SHA-256 `cd262e363fab93a67e0574fe11a59e346814158c10f7856ed448f991f965c389`.

## Exercise photo matching — 2026-12-19 UTC

- Normalize exercise names for bundled photo lookup and recover unambiguous small typos.
- Use drawings for known variants whose equipment or movement has no matching photo pair.
- Keep the source files and exercise names as entered. Correct the upstream photo attribution.
- Uploaded to Even Hub beta on 2026-12-19 UTC with release approval. Readback confirmed v1.1.14 on beta and v1.1.9 on public. The 3,082,683-byte download matched the packaged SHA-256 `b37dcbbbac3a0523d85eee7fb4a4f076727d6fc3de10b7810b8f5fbc1ab2a373`.

## Tennis workout promo capture — 2026-12-19 UTC

- Script the prompt-copy, tennis request, paste, photo scroll and YouTube-link sequence.
- Use a verified gallery-matched demo reply for the app screens. Capture the genuine Gemini reply
  separately and replay its text through the same capture before locking the edit.
  See `docs/video/storyboard-workout-glass.md`.

## Compact workout format help — 2026-12-19 UTC

- Use the same short format reference beside Add workout and the date’s paste field.
- Show the title rule only on the date page, where it applies.
- Give a tennis leg-day request as an example above the AI prompt.

## v1.1.11 · Edit and reset the AI workout prompt

- Put the title syntax first and show it in the sample. Explain where to paste the chat reply.
- Keep prompt edits while the app is open. Copy uses the edited text and Reset restores the template.
- Remove the weekday-reference shortcut from help. Existing workout text can still use it.

## v1.1.10 · Copy a Workout Glass prompt into an AI chat

- Add a copyable prompt on the Workouts page. It asks for paste-ready workout text and leaves a
  place to describe the desired session. Move the scheduled-day example into its own help disclosure.
- Accept a pasted plain-text code block and recognize a hyphenated upper- or lower-body title.
- The promo uses the new prompt flow and opens with a notebook at the gym.
  See `docs/video/storyboard-workout-glass.md`.

## v1.1.9: restore a backup from the workout web app

- Fixed web app imports that failed on workout measurements or camel-case test video IDs.
  The restore counts these alongside the other unsupported records and keeps the regular workout data.
- Added coverage for both records in an otherwise valid web app backup. Tagged Workout Glass
  backups and malformed workout records still go through strict validation.
- Merged in PR #27 (7d12ca7). Uploaded and promoted to Even Hub beta on 2026-12-13 UTC.
  Downloaded the served package and verified its SHA-256 against the local build (3,081,046 bytes,
  `337a164a5ce18f535c905c500843156f35612800aaae3b04eff8c4e3f66e8305`).
- Verified on 2026-12-17 that Even Hub lists v1.1.9 as Published on the public and beta channels.

## v1.1.8: timed sets show ELAPSED counting up (opened 2026-12-11 UTC)

The developer, 2026-12-11, starting the 20-minute bike: "it just says HOLD ... we should change HOLD to ELAPSED so it
works for all exercises which involve time elapsed". He chose ELAPSED counting up (not a relabelled countdown).

### Done (2026-12-11)

- [x] Glasses: a timed set shows `ELAPSED 00:15`, counting up from 00:00 to its length, its end time below; then
  DONE. A rest still counts down (`REST 01:27`). A snapshot from before 1.1.8 has no start time: its timed set shows
  `TIME 00:45` (time left). `timerLine` in `src/glass/panels.ts`.
- [x] Contract: timers carry an optional `holdFrom` (when the timed set started; `src/phone/glass-contract.js`,
  refused when after `holdUntil` or without one); the phone sets it when a timed set starts.
- [x] Timer box 162 px (was 136) for `R ELAPSED 100:00` (159 px in the G2 font); the top corners are 199 px each.
- [x] Checks: `npm test` 70 (new: ELAPSED from 00:00 to 19:59 then DONE, both sides, rest still counting down,
  old snapshots show TIME, the contract keeps/refuses `holdFrom`; the width sweep covers ELAPSED and TIME);
  `npm run test:simulator` PASS (`store/screenshots/05-hold.png` now `L ELAPSED`; the other six differ only in
  clock times and are kept); `npm run test:phone` PASS.
- [x] 1.1.8 (with the rest below) uploaded and promoted to beta 2026-12-11 (the developer: "Upload 1.1.8"); the
  served build hashes the same as the local package (3,081,080 bytes, SHA-256 5bf69041...82da92). The submission
  uses v1.1.8.
- [x] Portal screenshots 05-07 re-uploaded 2026-12-11 (05 now `L ELAPSED`), order unchanged.
- [x] Submitted v1.1.8 on 2026-12-11 at 19:29 UTC for the Daily Utility challenge, Routines track.
  The entry text in `store/listing.md` describes the timer counting up.
- [x] Even Hub approved the v1.1.8 contest entry on 2026-12-16. The portal shows **Awaiting publication**.
- [ ] Confirm campaign eligibility with Even DevRel before 2026-12-20 at 16:00 UTC. The portal still
  nominates v1.1.8 and shows **Entry received**, awaiting eligibility review. The build list shows v1.1.8
  as Approved with no channel, while v1.1.9 is public. The campaign rules require the nominated version
  to pass review and be publicly published by the deadline.

### Rest written in the workout (also 1.1.8, 2026-12-11)

The developer, testing the plank: "no rest timer between sets was started ... for anything with multiples ...
explicitly write the rest into all the workouts ... figure out how to write 30 second rest in short form".

- [x] `src/phone/parser.js` `parseRest`: `r60`, `r90s`, `r2m`, `r 1.5 min`, `rest 90s`, `rest 2 minutes`, `60s rest`
  (seconds when no unit; capped at an hour; `R 3x10` stays a right-side prescription). It is taken out of the
  target, so `3x10 r60` is still 3 sets of 10.
- [x] `src/phone/app.js` `restSeconds`: a written rest wins for every set kind, timed sets included (`r0` = none);
  without one, the old rule (wall sit 60 s; sets with reps use Settings; timed sets none). Workouts help text lists it.
- [x] Starter program rests: 120 s back squat, bench press, Romanian deadlift; 90 s leg press, overhead press,
  incline dumbbell press, bent-over row, pull-up; 60 s Bulgarian split squat, leg curl, leg extension, triceps
  pushdown, push-up, lat pulldown, barbell curl; 45 s calf raise, lateral raise, face pull; 30 s plank and side
  plank. One-set cardio has none.
- [x] Checks: `npm test` 72 (new: 13 written forms; every multi-set starter exercise has a rest of 30-180 s);
  `npm run test:phone` PASS with a new step (ticking plank set 1 on Saturday starts a 30 s rest);
  `npm run test:simulator` PASS (store set unchanged).

## v1.1.7: Delete all data in Settings (opened 2026-12-11 UTC)

The developer, 2026-12-11: "can we add an option to reset the app and delete all data. and make sure there's an
extra step where they have to type something like specific like delete all".

### Done (2026-12-11)

- [x] Settings > Delete all data (bottom of the page): what it deletes, "This cannot be undone", a backup
  reminder; inside a fold, a text box and a red button that stays disabled until the box reads DELETE ALL
  (case and extra spaces ignored; `eraseConfirmed` in `src/phone/util.js`, checked again on click).
- [x] `DeviceStore.eraseAll()` (`src/storage/store.ts`): removes every record of the current generation, the
  per-device settings (`wg:device`) and the glasses state (`wg:glass`), the index (`wg:meta`) last, then seals
  the write queue (`KeyValueStore.seal()`, `src/storage/kv.ts`) so a late save cannot recreate a key, and
  waits for the removals (retries a refused one). The app then reloads and starts as a first run.
- [x] Checks: `npm test` 68 (new: everything removed with the index last, nothing written after, next start a
  first run; an interrupted erase reads back as the starter program and no history; the phrase rule);
  `npm run test:phone` PASS with a new step (button off for no text and for wrong words, on for DELETE ALL;
  after the reload no history, the starter plan, a first run). The glasses simulator check was not re-run (no
  glasses code changed). Package `.local/workout-glass-1.1.7.ehpk` 3,080,546 bytes, SHA-256
  1e567ba48e45d4a1919461f58ae8bffacc33fa905f469d5224000c428e4420ba.
- [x] Uploaded and promoted to beta 2026-12-11 (the developer: not yet submitted, upload 1.1.7); the served
  build hashes the same as the local package. The submission uses v1.1.7 (`store/listing.md`).

## v1.1.6: the starter program becomes Legs / Push / Pull / Cardio (opened 2026-12-11 UTC)

The developer, 2026-12-11: "better if you change the exercises to standard bodybuilding workout: legs push pull
cardio day. so 4 standard workouts".

### Done (2026-12-11)

- [x] `src/phone/default-program.js`: MONDAY - Legs (back squat, leg press, Bulgarian split squat, leg curl, leg
  extension, calf raise), TUESDAY - Push (bench press, overhead press, incline dumbbell press, lateral raise,
  triceps pushdown, push-up), THURSDAY - Pull (Romanian deadlift, bent-over row, pull-up, lat pulldown, face pull,
  barbell curl), SATURDAY - Cardio (bike 20 min, rowing machine 10 min, treadmill run 15 min, plank 3x45s, side
  plank 2x30s each). The old Full body A/B and Short session are gone.
- [x] Eight more free-exercise-db photo pairs: incline dumbbell press, side lateral raise, triceps pushdown,
  pull-ups, wide-grip lat pulldown, face pull, barbell curl, stationary rowing; rules in `src/phone/photos.js`
  (any curl other than a leg or Nordic curl shows the barbell curl). All 23 starter slots have a photo
  (`tests/photos.test.ts`).
- [x] `scripts/demo-data.mjs`: six weeks of the four days. `scripts/check-phone.mjs`: single-leg page Monday index
  2, timed hold Saturday index 4; the tick/swipe checks keep Thursday (Romanian deadlift, then bent-over row with
  its bar picker). `scripts/check-simulator.mjs`: every weekday header becomes a saved workout; the picker counts
  5 (its quick workout plus the four).
- [x] Checks: `npm test` 65; `npm run build`; `npm run test:phone` PASS; `npm run test:simulator` PASS. The
  simulator's new captures differ from the committed set only in clock times and, on 01-pick, '1 of 5' for
  '1 of 4'; the committed set (also on the portal) is kept. Package `.local/workout-glass-1.1.6.ehpk` 3,079,776
  bytes, SHA-256 4e3845d16724e3783c69ab4fb98a52dd06a7deadb5af36622e72b3cd79acf18a.
- [x] Uploaded and promoted to beta 2026-12-11 (the developer chose 'Upload 1.1.6 and select it'); the served
  build hashes the same as the local package.
- [ ] Submission: the developer does Privacy and terms, then in one sitting selects v1.1.6, adds the Routines
  entry and presses Submit for review (`store/listing.md`, 'Submission sheet'): the portal keeps the build
  choice and the challenge entry only on the open page (checked 2026-12-11: a reload clears both).

## v1.1.5: a photo for every starter exercise (opened 2026-12-11 UTC)

From the developer's phone test of 1.1.4 (2026-12-11, screenshot of Full body A): bench press, bent-over row and
plank showed line drawings, the row a bike. "make sure that our default workouts actually have matching names with
our image repo that we're using so that we're not seeing stick figures". The 32 photos came from the private app,
whose program is mostly lower-body work; six of the 14 starter exercises had no photo rule and Wall sit was skipped.

### Done (2026-12-11)

- [x] Nine free-exercise-db photo pairs added to `public/img/exercises/` (480 px, as before): barbell squat, bench
  press (medium grip), bent-over barbell row, one-arm dumbbell row, plank, side bridge, standing military press,
  goblet squat, push-ups. Rules in `src/phone/photos.js` (bench press, overhead/military/shoulder press, OHP,
  push-up/press-up, dumbbell/one-arm/kettlebell row, bent-over/barbell/Pendlay row, side plank, plank, goblet
  squat, back/front/barbell squat). Copenhagen side plank stays a drawing.
- [x] Starter program: Wall sit (no photo in free-exercise-db) replaced by Glute bridge 3x12 (photo
  butt-lift-bridge). Full body B keeps a timed hold (side plank). `scripts/demo-data.mjs` follows.
- [x] Drawings: a weight-room row no longer draws as a bike (`src/phone/pictures.js`; rowing machine still does).
- [x] Checks: `npm test` 65 (new `tests/photos.test.ts`: every starter exercise has a photo pair on disk, 18 name
  cases, rows not drawn as a bike); `npm run build`; `npm run test:phone` PASS, `store/phone/` redrawn;
  package `.local/workout-glass-1.1.5.ehpk` 2,656,757 bytes, SHA-256
  6d06aaa2b80c0d9f4e6db82f39618ce644b5df27afe994c81f535b63d848fbf0.
- [x] Uploaded and promoted to beta 2026-12-11 (the developer chose 'Upload 1.1.5 only'): `evenhub ls` shows
  1.1.5 on beta, 2,656,757 bytes; `evenhub download 1.1.5` hashes the same as the local package.
- [x] Submission superseded by 1.1.6 (above).

## v1.1.4: fold old done sets in the set list (opened 2026-12-10 UTC)

From the developer's G2 test (2026-12-10, of his private app 0.3.0; it applies to both apps): "set list shows but
runs out of space past 6 sets". He chose "Fold old done sets only".

### Done (2026-12-10)

- [x] One line per set as before (one-sided: one line per side). When the set lines do not fit the 7 lines, the
  oldest done sets before the current set fold into one line `- N done` (N = the set lines folded, so 1L and 1R
  count 2), at the place of the oldest of them. As few fold as make the list fit; at least two (folding one gains
  nothing). The most recent done set before the current set keeps its line; the current set and every set after
  it keep theirs. Code: `setListLines` in `src/glass/panels.ts`.
- [x] Only when folding every set that may fold still leaves too many lines: fold them all (if that is two or
  more) and cut the furthest sets to come into `+N more` at the end. Last resort, when even that cannot show
  the current set (sets still to do before it, or a list of two or three lines): the 1.1.1 window.
- [x] The brief's cases, 7 lines:
  - One-sided, 4 sets, on set 3 L (8 lines): `- 2 done` (1L, 1R), `- L 10 x 20kg` (2L), `- R 10 x 20kg`
    (2R), `/ L 10 x 20kg`, `o R`, `o L`, `o R`: 7 lines, the rule taken literally.
  - Two-sided, 9 sets, on set 7: `- 3 done`, three done sets, `/ 5 x 70kg`, two `o 5 x 70kg`. The brief's
    example, `- 5 done` and four lines, folds two more than the 7-line list needs; it is exactly what the rule
    gives with 5 lines of room (the private app with two status lines). Tested both ways.
- [x] Width: `- 12 done` and every `- N done` / `+N more` up to the 60-set cap fit x 8-144 in the G2 font; the
  list stays anchored bottom-left.
- [x] Checks: `npm run build`; `npm test` (62, new: no fold when it fits, fold minimal, at least two, latest
  done kept, one-sided, smaller budgets 6 and 5 as with private-app status lines, fold with `+N more`, sets to
  do before the current one, and a sweep of 1 to 30 sets, one-sided 1 to 60 lines, every current set);
  `npm run test:phone` (390 px light and dark through the approved proxy, exit IP matched);
  `npm run test:simulator` (store screenshots: the set list is identical in all seven, only clock digits
  differ, so they are not redone); `npm run test:glasses-harness` (captures of both cases, every set-list line
  drawn, clear centre and right 8 px unlit); `npm run pack`: `.local/workout-glass-1.1.4.ehpk`, 2,173,177 bytes,
  SHA-256 `4a37864c5676d685d5726a1ca97203401663dc21929f0b63dc2e9b34290a21fa`.

### Open

- [x] 2026-12-10 ~22:15 UTC: beta 1.1.4 on Even Hub (the developer asked for the change while testing). The first
  upload ended in "fetch failed" with no build on the server (checked with `ls`); the one retry gave build id
  195230, 2,173,177 bytes, then `promote 1.1.4 --to beta`; 1.1.3 (195075) has no channel now. The SHA-256
  matched `4a37864c…4290a21fa` immediately before the upload.
- [x] 2026-12-10: app data survives a beta update. The developer checked on his phone that History from an
  earlier beta was still there after installing 1.1.4.
- [ ] Test 1.1.4 on G2 with an exercise of more than 7 set lines. Waits on: the developer.

## v1.1.3: the timer at the top centre (opened 2026-12-10 UTC)

From the developer's G2 test of 1.1.2: "the REST [Timer] and Hold [Timer] should be in the middle top. they are
not obvious enough on the top right corner".

### Done (2026-12-10)

- [x] The running timer is at the top centre, each line centred on x 288: line 1 `REST 01:27` (or
  `L HOLD 00:45`, `DONE` once it ends, as before), line 2 `End 12:36:18`. Box x 220-356, y 16-70, so both lines
  are above the clear centre (y 72-216). The box is as wide as the widest line it can show, measured in the G2
  font: `R HOLD 59:59` 121 px, `End 00:00:00` 118 px, `R HOLD 100:00` 133 px. Lines are centred with spaces
  (no alignment flag in SDK 0.0.16), at most 2.5 px off; the simulator framebuffer shows the timer ink centred
  at x 285.5-288.5. The timer container still captures the gestures.
- [x] Top right (x 356-568): the gym clock moved up to line 1 (`Gym 12:34`; `WORKOUT GLASS` before the gym
  starts), and the workout name is on line 2 (`Rest day` on a rest day), right-aligned. Chosen: both lines
  always, timer or not, so nothing in that corner jumps when a rest starts or ends. The gym clock's own line
  under the timer (x 432-568, y 72-99) is gone.
- [x] Top left (x 8-220): the exercise and "Set 3/4". The collision rule: a line is cut with "..." to fit the box,
  which ends at the timer's left edge; the widest timer line starts at x 227, so there is always a gap. Tested
  with long names in the G2 font, and in the simulator with "Single-leg Romanian deadlift with a pause" (cut
  to "Single-leg Romanian d...", the two pixel columns at the timer's edge dark).
- [x] No timer running: the top centre is empty, so it lights up only when something counts, and a glance tells
  "resting" from "go" (the hint at the bottom says what to do). The one exception: `GYM DONE` once the gym is
  finished, where the eye now looks for the state; the gym clock stops at the finish, top right.
- [x] A second timer (the other side) stays bottom right, as before.
- [x] Checks: `npm run build`; `npm test` (55, new: timer centring for every countdown and end time, the top
  row's boxes, the collision rule with long names, top centre empty / GYM DONE); `npm run test:phone` (390 px
  light and dark through the approved proxy, exit IP matched); `npm run test:simulator` (every frame: right
  8 px and clear centre unlit, timer ink centred on x 288 or nothing lit in the top centre); `npm run
  test:glasses-harness` (the long-name check); `npm run pack`: `.local/workout-glass-1.1.3.ehpk`,
  2,173,016 bytes, SHA-256 `0c505adeb5a0195b5ca9ce85f5d70de469e732a7afbf2238d0277f69786bd72e`.

### Open

- [x] 2026-12-10 ~20:10 UTC: beta 1.1.3 on Even Hub (the developer asked for the change while testing 1.1.2).
  Readback: build id 195075, version 1.1.3, 2,173,016 bytes, channel beta; 1.1.2 (195046) has no channel now.
  The SHA-256 matched `0c505ade…69786bd72e` immediately before the upload.
- [ ] Test 1.1.3 on G2: the timer at the top centre during a rest and a hold. Waits on: the developer.

## v1.1.2: hold only (opened 2026-12-10 UTC)

From the developer's G2 test of 1.1.1 (phone locked, glasses only, and the root double-press exit dialog both
work): "the single click to finish the set and finish the rest and finish the exercise is too sensitive to
accidental presses." He chose "hold only".

### Done (2026-12-10)

- [x] Long press (`LONG_PRESS_EVENT`, 9) does what a single press did in 1.1.1: set done and the rest timer,
  skip a running rest, start a timed-hold countdown (or, while one runs, end it and tick the set), on a rest
  day use the shown saved workout, move to the next exercise when this one is done, finish the gym after the
  last set. One function (`glassAction` in `src/phone/app.js`) decides it for both the gesture and the hint.
  - It acts on the start event, not on the release: the docs promise both events on `sysEvent` whichever
    container captures input; the wearer sees the set logged while the finger is still down; and a release
    lost when the app goes to the background cannot swallow the action. The release only re-arms.
  - One action per long press: a second `LONG_PRESS_EVENT` before the release is ignored for 2 s
    (`LONG_PRESS_REARM_MS`), in case a host repeats it while the finger stays down; after 2 s the next one
    counts, so a lost release never locks the gesture out.
  - Every source counts: right temple, left temple, R1 ring.
- [x] A single press logs nothing. It flashes the hint for 1 to 2 s (`FLASH_MS` 1000 plus the next tick):
  text brightness 3 to 4 (`textColor`, SDK 0.0.14+) and marks `> [hold] done <`. The marks replace spaces
  of the same width, so the words stay on the same pixels (unit test in the G2 font, and the simulator
  framebuffer: same lit pixels, alpha 230 at rest and 255 flashing).
- [x] The hint: bottom centre, one line on the corners' bottom line, box x 144-384, y 245-272. That is right of
  the set list (x 8-144), left of the bottom-right "Next" lines (from x 384), and below the clear centre
  (x 144-432, y 72-216). The words are centred on the display centre (x 288) and measured in the G2 font
  (`@evenrealities/pretext`); the two longest are moved left a few pixels so their flash marks fit.
  - Texts: `[hold] done`, `[hold] skip rest`, `[hold] start` (timed hold), `[hold] use workout` (rest-day
    pick), the developer's four, plus `[hold] next exercise` and `[hold] finish gym` for the two other
    things a press did in 1.1.1. No hint when a long press does nothing (no workout, gym finished).
  - The "Press: ..." lines in the corners are gone: the hint says it.
- [x] Unchanged: swipe = previous or next exercise (rest day: saved workouts); double press on the root page
  = `shutDownPageContainer(1)`.
- [x] Store text, Routines entry, release notes, README gestures and the phone's Settings help updated; store
  screenshots redone with the hint.

### Even Hub docs on long press (read 2026-12-10)

- Plain long press reaches the app as two events, "one when the press starts, one when the finger lifts",
  both on `event.sysEvent` "whichever container holds `isEventCapture`"; "A rebuild mid-press keeps the pair
  intact". SDK 0.0.14+, Even App 2.2.9+. https://hub.evenrealities.com/docs/build/device-apis
- Kept by the OS: "The OS claims tap then long press for its own menu" (the contextual menu).
  https://hub.evenrealities.com/docs/build/device-apis, https://hub.evenrealities.com/docs/build/contextual-menu
  No other long press is listed as the system's on those pages or the glossary.
- R1 ring: same gesture set as the G2 touchpads, long press and release included ("Same gesture set as Even
  G2, distinguishable by source"); `eventSource` 2 = ring. https://hub.evenrealities.com/docs/build/device-apis,
  https://hub.evenrealities.com/docs/reference/glossary. Not tested on a ring here.
- Not stated anywhere: the long-press duration, and whether a click also arrives at the end of a long press
  (if one did, it would only flash the hint).
- The older Input Sources page, https://hub.evenrealities.com/docs/guides/input-events, now redirects to Get
  Started. A search engine's copy of it lists no long press for the glasses or the ring; the device-APIs page
  (updated 2026-11-28) supersedes it. Contextual menu page updated 2026-11-04, glossary 2026-11-27.
- Simulator 0.9.5 sends `long_press` and `long_press_release` over its automation API and renders `textColor`.

### Checks (2026-12-10)

- [x] `npm run build`; `npm test` (53: input mapping incl. ring and named events, single press only flashes,
  one action per long press, re-arm, double press, hint text per state, hint geometry and flash in the G2
  font); `npm run test:phone` (390 px light and dark through the approved proxy, exit IP matched; raw events
  through the app's handler: a single press keeps the rest running, long presses skip it and tick the set);
  `npm run test:simulator` (the whole run by long press, hint checked before each, a single press on the
  picker and during a rest logs nothing and flashes without moving; right 8 px and centre unlit; 6
  containers); `npm run test:glasses-harness`; `npm run pack`: `.local/workout-glass-1.1.2.ehpk`,
  2,172,886 bytes, SHA-256 `72b440d469224d91e09dc7ad0832ee02755c723d6a3b1b4911c37d03cf876bc6`.

### Open

- [x] 2026-12-10 19:41 UTC: beta 1.1.2 on Even Hub (the developer asked for the change while testing 1.1.1).
  Readback: build id 195046, version 1.1.2, 2,172,886 bytes, channel beta, status Private; 1.1.1 (194911)
  has no channel now. The SHA-256 matched `72b440d4…cf876bc6` immediately before the upload.
- [x] 2026-12-10: the developer tested 1.1.2 on G2. His feedback was the timer position (1.1.3 above).
- [ ] Still open from 1.1.2 (nothing reported yet): does a long press register reliably at the firmware's
  threshold; is brightness 3 vs 4 visible on the glasses; a long press from the R1 ring, if one is to hand.
  Waits on: the developer.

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
    is one, then `+N more` for the sets left out. (1.1.4: replaced by the fold of old done sets, above.)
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
- [x] 2026-12-10: the developer tested 1.1.1 on G2: the phone-locked, glasses-only flow and the root double-press
  exit dialog both work. His one problem, accidental presses, is 1.1.2 above.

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
- [x] 2026-12-10: hexagon store icon. At the developer's request, the hexagon with two of its three faces white
  (`scripts/make-icon.mjs`, `store/icon/`), set on Even Hub with `evenhub update --icon` (`updated: [icon]`).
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
- [ ] Submit in the Dev Portal: Store listing → Publish to hub → build 1.1.3 once tested (the newest tested beta) → Add to submission → track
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
