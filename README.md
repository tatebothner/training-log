# Training Log

A personal workout log that runs on a phone and works with no signal. Plain HTML, CSS and JavaScript: no frameworks, no build step, no accounts, no trackers.

- **Today** shows the next planned workout. Tap a plate to log a set. Tap the numbers to change them.
- **Plan** holds the training block. Editing a planned day never changes what was logged, and logging never changes the plan.
- **History** and **Exercises** show past workouts and a library of standardized exercises.

## Where the data lives

Workouts are stored in the browser's IndexedDB on the phone and are never uploaded. Use **Backup** in the app to save a copy. This repo holds only the app and generic exercise names; `.gitignore` blocks training files from being committed by accident.

## Put it online with GitHub Pages

1. Settings → Pages → Deploy from a branch → `main`, `/ (root)`.
2. Open the published link in Safari on the phone, then Share → Add to Home Screen.
3. Open it from the home screen icon (not Safari) and load your training file there.

## Change it

Edit the files, raise `VERSION` in `sw.js`, and push. The app offers the update the next time it opens online.

Run it locally with `python3 -m http.server` and open `http://localhost:8000`. Open `http://localhost:8000/tests.html` to run the checks; every one should pass.

## Data model

| Record | Holds |
| --- | --- |
| `plan` | One planned day: date, session type, exercises with target sets. `orig` keeps the first version if it was edited |
| `sessions` | One workout: date, `planId`, exercises with `target` and logged `sets`, effort rating, notes |
| `exercises` | Custom exercises added in the app. The built-in library is `data/exercises.json` |

Weights are stored in kg. An exercise logged in pounds has `lb: true`, which only changes how it is shown and entered.

Every record has a stable `id` and an `updatedAt` time, so sync can be added later. Importing merges by `id`, and the newest copy wins.

Fonts: Barlow, SIL Open Font License (`fonts/OFL.txt`).
