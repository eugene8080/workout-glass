# Workout Glass: Even Hub store listing

Updated: 2026-12-10 (UTC), version 1.1.1. Copy each block into the Dev Portal field it names. All screenshots
and examples use invented data.

## Name

Workout Glass

(13 characters; matches `app.json` and the name on the glasses.)

## Tagline (short description, 50 characters or fewer)

Your gym week on your glasses, set by set

## Description (2,000 characters or fewer)

The same text without hard line wraps is in `store/description.txt` (1,978 characters), for
`--description-file`. Summary of what it says:

- Glasses: the exercise and set, every set of the exercise down the left side, the rest timer and gym clock
  top right, the next exercise bottom right;
  press = set done and rest timer, press again = skip the rest, press on a timed hold = countdown that ticks
  the set; swipe = previous or next exercise; on a rest day swipe through saved workouts and press to use
  one today; double press closes the app.
- Phone: week calendar and date picker; exercise pictures, form-video link, last time, prefilled sets, kg or lb
  per exercise, bar and plates, left and right side by side; pain 0 to 10 with a limit; workouts written as
  plain text, scheduled or used on any day, or pasted for one date; progress charts, body weight,
  left-vs-right balance, history; three styles, light and dark; CSV export, backup and restore.
- Private: no account, no server, no network access; stored on the phone; uninstalling deletes the data.
- Not medical advice.

## Routines track entry

**The task.** Getting through a planned strength session: which exercise and set comes next, what load and
reps to aim for, how long to rest, and recording what was done, left and right, without unlocking a phone
between sets.

**How Workout Glass completes it.** The day's workout runs on the glasses one set at a time. One press records
the set and starts the rest timer; the next set, its weight and the next exercise are already on screen. The
phone can stay locked in a pocket: timers count down from absolute end times, so they stay right when the
phone sleeps, and every press is saved at once.

**How it fits into repeated use.** Workouts are written once and scheduled on weekdays; each day opens on the
right one. Every session is kept, the next time an exercise comes up its sets start from last time's weight
and reps, and the Progress page shows each lift's trend, body weight and left-vs-right balance, week after
week.

## Release notes, version 1.1.1 (en)

The glasses now show every set of the exercise in the bottom-left corner: done sets with what you logged, the
current set and the sets to come. The gym clock moved under the rest timer.

## Release notes, version 1.1.0 (en)

Rebuilt from the developer's own workout app: week calendar, exercise pictures and form videos, bar and plate
maths, left and right sides, pain ratings, progress charts and history, plus the glasses: press for set done
and rest, swipe between exercises, all with the phone in your pocket.

## Permissions

None. `app.json` declares `"permissions": []`. The app does not use the network, location, microphone,
camera or photo album. Form-video links open YouTube outside the app only when you tap one.

## Privacy

- Your workouts, history, settings and pain ratings are stored only on your phone, in the Even Realities
  app's local storage for Workout Glass.
- Workout Glass has no account and no server. It sends nothing anywhere and contains no analytics or
  tracking. It has no network permission, and its content security policy allows no external connections.
- Export and restore happen only when you start them, on the Settings page.
- Uninstalling Workout Glass removes its stored data from your phone. Download or copy a backup first.
- Workout Glass does not read your name, email, location or any other personal information.

## Third-party services

None.

## Developer information

Developer: eugene8080. Source code (MIT licence): github.com/eugene8080/workout-glass. Contact details for
the listing are entered in the Dev Portal by the developer.

## Glasses screenshots (simulator framebuffer, synthetic data)

Made by `npm run test:simulator` from the simulator's screenshot API (576 × 288).

1. `store/screenshots/01-pick.png`: rest day, pick a saved workout.
2. `store/screenshots/02-set.png`: the first set with its reps and weight.
3. `store/screenshots/03-rest.png`: rest timer and gym clock; the set list on set 3 of 4 (two done, one current, one to come).
4. `store/screenshots/04-next-exercise.png`: the next exercise.
5. `store/screenshots/05-hold.png`: a timed hold counting down (left side).
6. `store/screenshots/06-all-done.png`: every set done.
7. `store/screenshots/07-gym-done.png`: gym finished.

## Phone screenshots (390 px, synthetic data)

Made by `npm run test:phone`: `store/phone/light-*.png` and `store/phone/dark-*.png` for week, day,
exercise (barbell, single-leg, timed hold), workouts, progress and settings.

## Icon

`store/icon/icon-24.png` (unchanged from 1.0.0): 24 × 24, opaque #F4F4F4 on transparent, complete 2 × 2
blocks (checked by `npm run icon`). The app's own launch screen uses the hexagon icon.
