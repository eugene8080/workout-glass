# Workout Glass

A gym logbook for your week that runs your workout on Even Realities G2 glasses, set by set, with rest timers,
while your phone stays in your pocket. Everything is stored on your phone. There is no account and no server.

Status: version 1.1.1, built for Even Hub. Not medical advice.

| Set | Rest | Timed hold |
| --- | --- | --- |
| ![A set with its reps and weight](store/screenshots/02-set.png) | ![Rest timer with its end time](store/screenshots/03-rest.png) | ![A timed hold counting down](store/screenshots/05-hold.png) |

1.1.0 is a port of the developer's own workout app (gym features) with its glasses display from Workout
Glass 0.2.1. It replaces 1.0.0, which was built from scratch; see `TODOS.md`.

## On the glasses

The panels keep the middle of your view clear. Top left: the exercise and set ("Set 2/3 L"). Top right: the
rest or hold timer with its end time, and the gym clock on the line under it. Down the left side: every set of
the exercise, one line per set, `-` done, `/` current, `o` to come (`- 5 x 60kg`, `/ L 10 x 20kg`, `o 30 s`).
Bottom right: the next exercise, or the other side's timer. Nothing is drawn in the right 8 px, where G2 can clip.

| Gesture | What it does |
| --- | --- |
| Press | Set done: starts the rest timer. During a rest: skip it. On a timed hold: start the countdown (it ticks the set). When the exercise is done: next exercise; at the end: finish the gym. |
| Swipe up / down | Previous / next exercise. On a rest day: the previous / next saved workout. |
| Press on a rest day | Do the shown saved workout today. |
| Double press | Close the app (`shutDownPageContainer(1)`, the system exit dialog). Everything is already saved. |

The glasses follow the exercise you open on the phone, and the phone page follows the glasses.

## On the phone

- **Week**: eight weeks of hexagons (shade = sets done), week arrows and a date picker; open any day to log or
  correct it.
- **Day**: the day's exercises with pictures and progress; pick a saved workout or paste a plan for that date
  only, and go "Back to" the scheduled one.
- **Exercise**: photo or line drawing, form-video link, how-to, last time, sets prefilled from last time or the
  program, kg or lb per exercise, a Bar picker (enter only the plates), left and right side by side for
  single-leg work, add or remove sets, a rest timer per side, timed holds, and pain 0 to 10.
- **Workouts**: one box per workout, written as plain text (`Goblet squat: 3x10 @ 16kg`, `Side plank: 2x30s
  each`), scheduled on a weekday or not; copy, use today, delete, add; or edit everything as one text.
- **Progress**: weekly stats, all lifts on one chart (actual or relative, heaviest set or estimated 1-rep max,
  sides, 1M/3M/6M/All), body weight, left vs right balance, full history.
- **Settings**: default unit, rest timer, pain limit, three styles in light and dark, CSV export, and a full
  backup (download or copy) with a validated restore (file or pasted text).

## Build and check

Needs Node.js 22.18 or newer (it runs the TypeScript tests directly).

```sh
npm ci
npm run build           # type check and Vite build into dist/
npm test                # unit tests: storage, glasses loop, input, layout, writer, parser
npm run test:phone      # phone page at 390 px, light and dark (Playwright, Microsoft Edge)
npm run test:simulator  # a whole workout from the glasses in the Even Hub simulator; store screenshots
npm run pack            # .local/workout-glass-1.1.1.ehpk
```

`npm run dev` serves the app at `http://127.0.0.1:5190/`. Add `?browser=1` to use the phone page in a normal
browser; data then stays in that browser and nothing is drawn on glasses.

The browser checks load only `127.0.0.1` and block every other request. To route the browsers through a
proxy, set `WG_BROWSER_PROXY` and `WG_EXPECTED_EXIT_IP`: the run checks the exit IP inside the browser first
and stops on a mismatch.

Code layout: `src/phone/` the phone app (ported, plain JavaScript), `src/storage/` storage on the phone and
backup validation, `src/glass/` the glasses display, gestures and tick loop, `src/main.ts` the start-up.

## Privacy

- No account, no server, no analytics. The app has no permissions (`"permissions": []`), so it cannot use the
  network, and its content security policy allows no external connections.
- Your data is stored only on your phone, in the Even Realities app's storage for Workout Glass. Uninstalling
  the app deletes it: download or copy a backup first.

## Licence and credits

MIT licence: see `LICENSE`. Exercise photos from free-exercise-db (Unlicense). Fonts Work Sans, Barlow
Condensed, Outfit and Nunito Sans (SIL Open Font License). The native page pattern is adapted from Orca Glass
by 2ero20ne (MIT). Full notices in `THIRD-PARTY-NOTICES.md`.
