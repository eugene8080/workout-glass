# Workout Glass: working on this repo

Workout Glass is a standalone Even Hub app for Even Realities G2 glasses. It runs a gym routine set by set on the
glasses, with a rest timer, and keeps every routine and log on the phone. It has no account, no backend and no
network permission.

## This repo is public-facing

The GitHub repo is private while v1.0.0 is built. The coordinator makes it public before the contest submission.
Write every tracked file, commit message and PR text as if it were public now.

- Do not write personal or work email addresses, real names (the GitHub handle `eugene8080` is fine), PC or tailnet
  names, IP addresses, local user paths, tokens, account or database IDs, or tester lists.
- Use no real workout or health data. Fixtures, screenshots, store material and demos use invented routines and
  numbers.
- Before each commit, scan the staged diff. This PowerShell line must print nothing:
  `git diff --cached | Select-String -Pattern '[\w.+-]+@[\w-]+\.[\w.]+|pscapital|ewong|workers\.dev|[A-Z]:\\(Users|dev)\\'`
- Code copied from Eugene's private repo `eugene8080/workout-app` (folder `g2/`) is his own and is licensed MIT here.
  Code adapted from `2ero20ne/orca-glass` keeps its MIT notice in `THIRD-PARTY-NOTICES.md`.

## Making a change

1. Work on a branch, push it and open a pull request.
2. Run the checks: `npm run build` (TypeScript and Vite) and `npm test`. For a glasses change, add simulator
   screenshots. For a phone-page change, load the page in Playwright at 390 px wide with no page errors. Agent
   browsers use the machine's approved proxy (see the global agent instructions), never a direct connection.
3. Merge with a merge commit yourself and delete the branch.
4. Sign each commit with a trailer `Agent: <provider> <model>`.

## Even Hub

- Package `com.eugene8080.workoutglass`, name `Workout Glass` (20 characters or fewer, never the word "Even").
- An upload to the beta channel needs Eugene's OK for that release. Public publication and the contest submission
  are Eugene's own steps in the Dev Portal.
- A published version number is permanent: bump the version for every fix.
- Contest: Even Hub "Daily Utility", track Routines. The app must be published on Even Hub before
  2026-12-21 00:00 GMT+8 (2026-12-20 16:00 UTC). Review takes 2 or more days, so submit by about 2026-12-16.
- Reviewers test with the phone locked and the Even Realities app in the background. On the root page, a double
  press must call `bridge.shutDownPageContainer(1)`.
