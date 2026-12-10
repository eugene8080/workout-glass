# Workout Glass

Run your gym routine on Even Realities G2 glasses: the current exercise, the set, the target and a rest timer,
hands free. Routines and logs stay on your phone. There is no account and no server.

Status: version 1.0.0, built for Even Hub. Not medical advice.

| Home | Set | Rest |
| --- | --- | --- |
| ![Home screen: today's routine](store/screenshots/01-home.png) | ![A set with its target and last time](store/screenshots/02-set.png) | ![Rest timer with large digits](store/screenshots/03-rest.png) |
| **GO** | **Menu** | **Done** |
| ![GO on the next set after the rest](store/screenshots/04-go.png) | ![Workout menu](store/screenshots/06-menu.png) | ![Workout done with the week count](store/screenshots/08-finish.png) |

## What it does

On the glasses:

- **Home** shows today's routine from your week plan, how many exercises it has and about how long it takes.
- **Set** shows the exercise, "Set 2/3", the target ("10 × 20 kg", or "L 10 × 20 kg" for one side), what you did
  last time, and the next exercise.
- **Rest** counts down in large digits from a fixed end time, so it stays right even if the phone sleeps. When
  it ends you see "GO · Set 3/3".
- **Finish** shows the sets done, the time and your workouts this week.
- The workout is saved after every press. If the app closes, it resumes where you were.

On the phone (open Workout Glass in the Even Realities app):

- **Routines**: create, edit, reorder and delete routines. Each exercise has sets; reps or seconds for a timed
  hold; a weight in kg or lb, or bodyweight; rest in seconds; and an optional "each side" setting (left and
  right sets alternate). Copy one of three example routines, or paste a routine as text, one exercise per line
  (`Bench press: 3x8 @ 40kg, rest 2 min`).
- **Plan**: pick a routine for each weekday.
- **History**: every session with its sets; correct reps or weight afterwards; last time per exercise; workouts
  this week against a weekly target (3 by default) and your streak of weeks on target.
- **Settings**: default unit and rest, weekly target, and backup: copy or download all data as JSON, and restore
  it with a full check first.

| Phone, light | Phone, dark |
| --- | --- |
| ![Today page](store/phone/light-today.png) | ![Routines page](store/phone/dark-routines.png) |

## Glasses gestures

| Gesture | Home | Set | Rest | Menu | Finish |
| --- | --- | --- | --- | --- | --- |
| Press | Start the routine | Set done: log it, start the rest | Skip the rest | Choose | Back to home |
| Swipe up / down | Previous / next routine | Previous / next exercise | Change what comes next | Move | Back to home |
| Double press | Exit (system dialog) | Open the menu | Open the menu | Back to the workout | Exit (system dialog) |
| Long press | – | Log the reps (or seconds) you actually did | – | – | – |

The menu has **Resume**, **End workout** (saves the sets done so far) and **Close app** (keeps the workout for
next time). The touchpads on the glasses and the R1 ring work the same way.

## Install

Workout Glass will be on Even Hub: open the Even Realities app, go to Even Hub and search for Workout Glass.
The store link will be added here once the app is published.

## Build from source

Needs Node.js 22.18 or newer, which runs the TypeScript tests directly (development uses Node 24).

```sh
npm ci
npm run build         # type check and Vite build into dist/
npm test              # unit tests (node --test)
npm run test:phone    # phone page in a 390 px browser, light and dark (Playwright, Microsoft Edge)
npm run icon          # regenerate and check the store icon
npm run test:simulator  # drive the glasses flow in the Even Hub simulator and save store screenshots
npm run pack          # write .local/workout-glass-1.0.0.ehpk
```

`npm run dev` serves the app at `http://127.0.0.1:5190/`. Add `?browser=1` to try the phone page in a normal
browser; it then keeps data in that browser's local storage and shows nothing on glasses.

The browser checks only load `127.0.0.1` and block every other request. To route the browsers through a proxy,
set `WG_BROWSER_PROXY` and `WG_EXPECTED_EXIT_IP`: the run then checks the exit IP inside the browser first and
stops on a mismatch.

Code layout: `src/workout.ts` is the workout state machine, `src/model.ts` the data model and validation,
`src/storage.ts` the storage format, migrations and backup checks, `src/plan.ts` the week plan and history
maths, `src/screens.ts` what each glasses screen shows, `src/native.ts` and `src/writer.ts` the display path,
`src/app.ts` the controller and `src/phone.ts` the phone page.

## Privacy

- No account, no server, no analytics. The app has no permissions (`"permissions": []`), so it cannot use
  the network, and its content security policy allows no external connections.
- Routines, the plan, settings and history are stored only on your phone, in the Even Realities app's storage
  for Workout Glass.
- Export and import happen only when you press the buttons in Settings.
- Uninstalling the app removes its data from the phone. Export a backup first if you want to keep it.

## Not medical advice

Workout Glass is a logbook and timer. It gives no training, health or medical advice. The example routines are
invented examples; change them to suit you. Check with a qualified professional before you start a new exercise
programme.

## Licence and credits

MIT licence: see `LICENSE`.

The native page startup, rebuild fallback and text-update pattern is adapted from
[Orca Glass](https://github.com/2ero20ne/orca-glass) by 2ero20ne (MIT); see `THIRD-PARTY-NOTICES.md`. Text is
measured with Even Realities' `@evenrealities/pretext` and drawn through `@evenrealities/even_hub_sdk`.
