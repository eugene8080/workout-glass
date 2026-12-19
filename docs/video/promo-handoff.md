# Workout Glass promo: asset check and Gemini handoff

Updated: 2026-12-19 (UTC).

Story and approved narration: `docs/video/storyboard-workout-glass.md`. Synthetic workout reply:
`docs/video/tennis-demo-workout.txt`. Media is local and gitignored; `<lifestyle folder>` holds the approved
casting and scene images, and `<work folder>` holds captures and renders. This cut is separate from the app's
YouTube player.

## Asset check (silent rough cut, 75 s, built 2026-12-19)

```text
Shot  Time     Asset                              State
----  -------  ---------------------------------  ---------------------------
01    0-4      scene-01.jpg (notebook at rack)    have still, clip optional
01b   4-8      capture/01-workout-log             captured (1.1.13 build)
03    8-12     scene-03 (second lifter, phone)    MISSING: Gemini still
03c   12-20    capture/tennis/03c Gemini video    MISSING: Eugene records
03d   20-28    03d, 03e phone stills              have
04    28-40    04a, 04b, 04c, 04d phone stills    have
05a   40-44    scene-04 (phone into pocket)       MISSING: Gemini still
05b   44-53    scene-05 (POV) + real G2 capture   G2 captured; POV MISSING
06    53-60    06-week, 06a five-series graph     captured / have
07    60-70    07-export-backup                   captured
08    70-75    end card                           rendered
```

- Missing stills run as labelled placeholders (red tag) in the rough cut. The build script picks
  `scene-NN.mp4`, then `scene-NN.jpg`, then the placeholder, so dropping a file in and re-running is the only edit.
- `scene-02.jpg` (lead at a laptop) is not in the approved script. It stays unused.
- All phone captures use the synthetic fixture: 390 px wide at 3x scale, dark mode, 1.1.13 build (`0f98c52`).
  The G2 capture is the official simulator framebuffer, 576x288, with the same Tennis Leg Day workout.
- Known detail to accept or fix: the YouTube results screen (`04c`) shows other creators' thumbnails and channel
  names. It is a brief search-results view. Blur it in the final render if you prefer no third-party names.
- Known detail: the phone capture logs in kg; the Progress stills are in lb. Both are real settings.
- Narration timing: line 1 (19 words, 0-8 s) needs about 8.3 s at 2.5 words a second with the lead-in and tail.
  Either slow that read to about 2.3 words a second or start the shot 0.5 s earlier by taking it from the backup
  shot, which has 5 s of spare hold.

## What needs Eugene

1. Three stills in Gemini (prompts below), then optionally four clips from them.
2. One screen recording of the real Gemini chat (shot 03c).
3. A yes to spend ElevenLabs credits: 7 scene lines, about 630 characters, one voice, one take per line.
4. Music licence choice (Pixabay Content License or YouTube Audio Library).

## Gemini stills (3)

In the Gemini app: upload the reference images named under each prompt, paste the prompt, download the result with
the exact file name into `<lifestyle folder>`. Pick the best of the variants; do not rename after approving.

Shared rules: no text, logos, screens, hologram or content on the lenses anywhere.

### scene-03.jpg: second lifter copies the prompt (wide, 16:9)

Upload: `cast-second.jpg` and `scene-01.jpg` (same gym).

```text
Use the first image for the exact same person (blonde hair in a ponytail, dark green tank top, black leggings, round glasses) and the second image for the exact same gym. 16:9 photograph, 35mm lens, soft daylight from the windows plus overhead light. She sits on the end of a bench between sets, looking down at a phone held in both hands, thumb about to tap; the phone screen faces her and away from the camera. Composition: her head in the left third of the frame, turned slightly to the right; leave the upper-right third clear and uncluttered, with a soft out-of-focus gym background. A water bottle and a towel beside her. Natural, candid, mid-task, not posing. NOT: no text, no UI, no logos, no readable screen, no hologram, nothing on the glasses lenses, no brand names on equipment.
```

### scene-04.jpg: phone into the pocket (wide, 16:9)

Upload: `cast-second.jpg` and `scene-03.jpg` (after you pick it).

```text
Use the first image for the exact same person and the second image for the exact same gym and lighting. 16:9 photograph, 35mm lens. She has just stood up from the bench and is sliding a phone into the pocket of her black leggings with one hand, the other hand resting on a dumbbell handle at her side; she looks ahead at the rack with calm focus. The phone screen is dark and faces her body. Composition: her head in the left third of the frame, turned slightly to the right; upper-right third clear and soft. Natural, candid. NOT: no text, no UI, no logos, no readable screen, no hologram, nothing on the glasses lenses.
```

### scene-05.jpg: first-person view at the rack (POV, 16:9)

Upload: `scene-04.jpg` (after you pick it) for the gym.

```text
First-person point of view at eye level in the same gym: the viewer stands facing a squat rack and holds one dumbbell vertically against the chest with both hands, goblet-squat style; only the hands and the dumbbell show at the bottom of the frame. The centre of the frame is a calm, plain, mid-dark wall and floor area with soft out-of-focus equipment far away. 16:9, natural daylight, shallow depth of field, almost static camera. NOT: no text, no UI, no logos, no screens, no hologram, no glasses frame, no readable writing anywhere.
```

## Gemini clips (4, optional, after the stills)

Image-to-video, 16:9, 6 to 8 seconds, camera almost static. Upload the named still as the first frame. Download as
`scene-NN.mp4` into `<lifestyle folder>`. The rough cut uses a 5 % push-in on the still until the clip arrives.

```text
scene-01.mp4 (upload scene-01.jpg): The man writes slowly in the small notebook with the pencil, glances at the page, and writes again. Natural breathing. Camera almost static with a very slight drift. NOT: no readable writing, no text, no logos.
```

```text
scene-03.mp4 (upload scene-03.jpg): She looks at the phone, taps once with her thumb, and lifts her eyes briefly toward the gym floor. Camera almost static. NOT: no text on the phone, no logos, no hologram.
```

```text
scene-04.mp4 (upload scene-04.jpg): She finishes sliding the phone into her pocket, rolls her shoulders, and steps toward the rack. Camera almost static. NOT: no text, no logos, no hologram, nothing on the lenses.
```

```text
scene-05.mp4 (upload scene-05.jpg): First-person view: the dumbbell rises and settles at the chest, a small natural sway, the view lowers slightly into a squat and returns. Keep the centre of the frame calm and mid-dark. NOT: no text, no UI, no screens, no hologram, no glasses frame.
```

## Shot 03c: real Gemini recording (Eugene)

1. In the Workout Glass phone page open **Create a workout with AI** and tap **Copy AI prompt**.
2. In a clean Gemini chat paste it, then below the `=====` line type exactly:
   `Leg day workout for tennis player`
   and on the next line:
   `Use these exercise names exactly as written: Goblet squat, Bulgarian split squat, Romanian deadlift, Standing dumbbell calf raise, Side plank, and Stationary bike. Finish with the bike. Put the colon directly after each exercise name.`
3. Send, then copy the code block. Screen-record 8 to 12 s from paste to the copy; hide the account area.
4. Save the video as `capture/tennis/03c-gemini-request-and-reply.mp4` and the copied text as
   `capture/tennis/gemini-reply.txt`. Then re-run the capture so the phone screens match the real reply:
   `node scripts/capture-tennis-promo.mjs <lifestyle folder>/capture/tennis/gemini-reply.txt`

## Build commands

```powershell
# Phone and G2 captures, from a tree built at the release commit (see the storyboard)
node scripts/capture-promo-screens.mjs <work folder>/capture
node scripts/capture-promo-g2.mjs <work folder>/capture/g2
# Silent rough cut: uses real stills and clips as they appear, placeholders until then
node scripts/build-promo-cut.mjs <lifestyle folder> <work folder>
```

## Not done yet

- ElevenLabs narration, music, timed captions, loudness, 4K render and 9:16 cut: waiting for the stills,
  the Gemini recording and the credit and music decisions above.
- No upload to YouTube.
