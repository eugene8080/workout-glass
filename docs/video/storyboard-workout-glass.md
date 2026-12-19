# Workout Glass promo

Updated: 2026-12-19 (UTC).

For lifters who track their sessions and anyone who wants to turn an AI chat into a workout they can
run on the phone or on G2. Target a 75-second main cut for the Even Hub listing and YouTube.
Capture public v1.1.13, built from release code at commit `0f98c52`, with synthetic workout data.
Media lives in `.local/video-lifestyle/`.
Asset check, Gemini prompts and build commands: `docs/video/promo-handoff.md`.

## Script

| Time | Picture | Narration |
| --- | --- | --- |
| 0–8s | The lead writes in a notebook at the rack. Cut to the Workout Glass log. | I used to take a notebook and pencil to the gym. Now I track my sets in Workout Glass. |
| 8–28s | The second lifter copies the prompt in Workout Glass. In Gemini, show the pasted prompt at the divider and her typing the tennis request. Cut from Gemini’s workout block to pasting it into Workout Glass and tapping **Use this workout**. | I copy the app’s prompt into my AI chat, then type what I want. Here, it’s a leg day for a tennis player. I copy the reply back into Workout Glass, and it’s ready to log. |
| 28–40s | Hold on **Tennis Leg Day**, scroll through the exercise photos, then open a lift and tap **Find a form video on YouTube**. Show the YouTube window, then cut back to a set being logged on the phone. | I can scroll through the exercises, check a form video on YouTube, and log a set right on my phone. |
| 40–53s | She pockets the phone. Cut from a long press after the set to the real G2 capture over her POV. | With G2, my phone stays in my pocket. I see the set on my glasses, and one long press logs it and starts the rest timer. |
| 53–60s | Show the Week calendar, then hold on the all-time graph of deadlift, back squat, bench press, shoulder press and the dashed body-weight line. Keep the date axis and the deadlift’s rise from 150 to 300 lb readable. | The calendar shows when I trained. The graph shows how my lifts are progressing. |
| 60–70s | Show CSV export, full backup and restore in Settings. | Your training log is yours. Export a spreadsheet-ready CSV, or save a full backup you can restore on another phone. |
| 70–75s | End card with the app icon, developer name and store line. | Workout Glass by Quiet Signal Apps. Available on Even Hub. |

## Shots and screen assets

Paths below are relative to `.local/video-lifestyle/`. Use the approved lifestyle still when its
clip is pending. Keep real screen text readable and cut around loading delays.

| Time | Asset | Kind | What to capture |
| --- | --- | --- | --- |
| 0–8s | `scene-01.jpg` / `scene-01.mp4`, `capture/01-workout-log.mp4` | Lifestyle and app | Notebook at the rack, then the real phone log. |
| 8–12s | `scene-03.jpg` / `scene-03.mp4`, `capture/tennis/03a-copy-prompt.png` and `03b-prompt-copied.png` | Lifestyle and app | Open **Create a workout with AI** and tap **Copy AI prompt**. Cut on the copy confirmation. |
| 12–20s | `capture/tennis/03c-gemini-request-and-reply.mp4` | Real Gemini recording | In a clean chat, paste, type below the divider, send and copy the result from the code block. Hide the account area. |
| 20–28s | `capture/tennis/03d-paste-workout.png` and `03e-workout-applied.png` | App | Paste into **Paste a workout for this day** and tap **Use this workout**. Show the workout title before scrolling. |
| 28–34s | `capture/tennis/04a-workout-gallery.png` and `04b-lift-and-youtube-link.png` | App | Scroll the thumbnail cards and open the first photographed lift. Let the start and end positions show. |
| 34–37s | `capture/tennis/04c-youtube-popup.png` | External window | Tap the app’s smart link and cut to the YouTube search window. Show the search term. Frame out any account UI. |
| 37–40s | `capture/tennis/04d-set-logged.png` | App | Return to the exercise and check off a set. |
| 40–53s | `scene-04.jpg` / `scene-04.mp4`, `scene-05.jpg` / `scene-05.mp4`, `capture/05-g2-set-and-rest.mp4` | Lifestyle and real HUD | Phone into pocket, then real G2 set and rest capture over the POV. |
| 53–60s | `capture/06-week-and-progress.mp4`, with `capture/tennis/06a-progress-five-series.png` as the graph still | App | Cut from Week to **Progress → All lifts** with **All** and **Heaviest set** selected and weights in pounds. Leave **Values** off to keep the five lines legible. Across 18 demo sessions from January 2025 to December 2026, deadlift goes from 150 to 300 lb, squat from 110 to 215, bench from 75 to 135, shoulder press from 45 to 80, and body weight from 163 to 172. Use `06c-progress-first-values.png` and `06c-progress-latest-values.png` for endpoint close-ups. |
| 60–70s | `capture/07-export-and-backup.mp4` | App | CSV export and backup options. |
| 70–75s | `capture/08-end-card.png` | End card | Workout Glass by Quiet Signal Apps. Available on Even Hub. |

The live app sequence is in `capture/tennis/phone-tennis-workflow.webm`. Its `timeline.json`
marks the cut points. `capture/tennis/phone-tennis-preview.mp4` is a trimmed preview of the app
and YouTube screens, with the Gemini cut still open. The stills are 390 CSS pixels wide at 3×
device scale. All six demo thumbnails loaded and the link opened YouTube results for
“Goblet squat exercise form.” Keep the AI-scene disclosure on the first and last shots.
Exercise photo credits are in `THIRD-PARTY-NOTICES.md`.

## Gemini and gallery handoff

One browser text generation for this sequence. On camera, append this line to the prompt exactly:

```text
Leg day workout for tennis player
```

For the promo, add the following on the next line of the same message. The app’s bundled photo
matcher already recognizes these names. Giving Gemini the names directly keeps the shot reproducible
and avoids asking it to browse GitHub.

```text
Use these exercise names exactly as written: Goblet squat, Bulgarian split squat, Romanian deadlift, Standing dumbbell calf raise, Side plank, and Stationary bike. Finish with the bike. Put the colon directly after each exercise name.
```

This is a capture instruction. The app’s default prompt stays general. New lifts may use a drawing
when no gallery photo matches. Cardio may use the built-in fallback. The app’s match rules are in
`src/phone/photos.js`. Check the photo itself as well as the name before filming a lift.

`docs/video/tennis-demo-workout.txt` is the synthetic reply used to prepare the app screens. The
Gemini recording is pending. Save the actual reply as `gemini-reply.txt` and run the capture
with that file so the reps, rests and exercise names match across the edit:

```powershell
npm run build
node scripts/capture-tennis-promo.mjs .local/video-lifestyle/capture/tennis/gemini-reply.txt
```

The capture checks that strength exercise names resolve to bundled files and that the app actually
loads the thumbnails. The form link opens YouTube search in a new window. If the signed-out results
screen is unavailable in the browser, record that window on the phone from the same app link.
