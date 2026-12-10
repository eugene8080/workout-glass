# Workout Glass: Even Hub store listing

Updated: 2026-12-10. Copy each block into the Dev Portal field it names. All screenshots and examples use
invented data.

## Name

Workout Glass

(13 characters; matches `app.json` and the name on the glasses.)

## Tagline (short description, 50 characters or fewer)

Your gym routine, set by set, with a rest timer

## Description (2,000 characters or fewer)

The same text without hard line wraps, for `--description-file`, is in `store/description.txt` (1,579
characters).

Workout Glass runs your gym routine on your G2 glasses, one set at a time, so your phone can stay in your
pocket.

On the glasses:
- The home screen shows today's routine, the number of exercises and about how long it takes. Press to
  start; swipe to pick another routine.
- Each set shows the exercise, the set number, the target (for example 10 × 20 kg, or L 10 × 20 kg for
  one side) and what you did last time.
- Press when the set is done. The rest timer starts with large digits and shows what comes next. Press to
  skip the rest; when it ends you see GO and the next set.
- Swipe to move to another exercise if a machine is busy. Long press to log the reps you actually did.
- Double press for a menu: resume, end the workout, or close the app.
- At the end you see the sets done, the time, and your workouts this week.

On the phone:
- Make and edit routines: sets, reps or timed holds, weight in kg or lb or bodyweight, rest, and left and
  right sides.
- Start from three example routines, or paste a routine as text.
- Plan your week: pick a routine for each day.
- History: every session with its sets. Correct the reps or weight of a set afterwards. See your last
  values for each exercise, your workouts this week against a weekly target, and your streak of weeks on
  target.
- Back up all your data as a file or copied text, and restore it later.

Private by design: no account, no server, no network access. Your routines and history stay on your phone.

Workout Glass is not medical advice. Check with a qualified professional before you start a new exercise
programme.

## Routines track entry

**The task.** Getting through a planned strength session: knowing which exercise and set comes next, what
load and reps to aim for, how long to rest, and recording what was done. Without help this means
unlocking a phone between sets, scrolling a notes app or a spreadsheet, and timing rests on a separate
clock.

**How Workout Glass completes it.** The routine runs on the glasses one set at a time. One press records
the set and starts the rest timer; the next set and last time's values are already on screen. The phone
can stay locked in a pocket for the whole session: the timer uses absolute deadlines, so it stays correct
even if the phone sleeps, and an interrupted workout resumes where it stopped.

**How it fits into repeated use.** Routines are made once and reused. A week plan puts the right routine on
the glasses home screen each day ("Today: Full body A"). Every session goes into history, and the next
time the same exercise comes up the glasses show what was done last time, so the user knows when to add
weight. The weekly count and the streak of weeks on target give a reason to come back three times a week.

## Release notes, version 1.0.0 (en)

Runs your gym routine on G2 glasses set by set, with a large rest timer and last time's values. Plan your
week, keep your history and back it up, all on your phone.

## Permissions

None. `app.json` declares `"permissions": []`. The app does not use the network, location, microphones,
camera or photo album.

## Privacy

- Your routines, week plan, settings and workout history are stored only on your phone, in the Even
  Realities app's local storage for Workout Glass.
- Workout Glass has no account and no server. It sends nothing anywhere and contains no analytics or
  tracking. It has no network permission, and its content security policy allows no external connections.
- Export and import happen only when you start them, on the Settings page. An exported backup is a JSON
  file or text that you choose where to keep.
- Uninstalling Workout Glass removes its stored data from your phone. Export a backup first if you want to
  keep it.
- Workout Glass does not read your name, email, location or any other personal information.

## Third-party services

None.

## Developer information

Developer: eugene8080. Source code (MIT licence): github.com/eugene8080/workout-glass (public at
submission). Contact details for the listing are entered in the Dev Portal by the developer.

## Screenshots (simulator framebuffer, synthetic data)

Made by `npm run test:simulator` from the simulator's screenshot API (the same framebuffer as its
screenshot button).

1. `store/screenshots/01-home.png`: home, today's routine.
2. `store/screenshots/02-set.png`: a set with target and last time.
3. `store/screenshots/03-rest.png`: rest timer with large digits.
4. `store/screenshots/04-go.png`: GO after the rest.
5. `store/screenshots/05-next-exercise.png`: swipe to the next exercise.
6. `store/screenshots/06-menu.png`: workout menu.
7. `store/screenshots/07-log-actual.png`: long press to log actual reps.
8. `store/screenshots/08-finish.png`: workout done, week count and streak.
9. `store/screenshots/09-home-after.png`: home after the workout.

## Icon

`store/icon/icon-24.png`: 24 × 24, opaque #F4F4F4 on transparent, complete 2 × 2 blocks (checked by
`npm run icon`). Source: `store/icon/icon.svg`. Preview: `store/icon/icon-preview-240.png`.
