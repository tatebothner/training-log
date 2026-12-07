# Training Log

A workout log for the gym floor. It runs on an iPhone from the home screen, works with no signal, and keeps every workout on the phone.

**Open it:** [tatebothner.github.io/training-log](https://tatebothner.github.io/training-log/)

Built for tired hands between sets: big buttons, few taps, sensible defaults. Plain HTML, CSS and JavaScript, with no framework, no build step, no accounts and no trackers.

## What it does

**Today** shows the next planned workout. Tap Start, then tap the round plate beside each set to log it.

While you train:
- **Rest timer.** Starts after each set and beeps when it's time to go. The time suits the lift: 3:00 for squats and deadlifts, less for smaller lifts. Tap **Rest** to pick your own.
- **Warm-ups.** Barbell lifts ramp up from the empty bar to the day's weight, rounded to plates you can load.
- **Plates per side.** Every barbell set says what to put on the bar, in kg or lb.
- **Max sets.** Plan a set as "as many reps as you can" and log what you got. It reads "7 (max)" in History.
- **Change the workout as you go.** **Edit list** lets you drag exercises into a new order, swap one for another, or remove one.
- **Short on time** hides everything but the main work.
- **How did it feel?** Easy, Good or Hard after each exercise, so the next session can go up or hold.

Around it:
- **Plan.** The training block, day by day. Edit or move a day, change sets and reps, or skip it. Editing the plan never changes a workout you've logged.
- **History.** Every workout, with the sets, effort and notes.
- **Exercises.** About 260 standard exercises, plus your own. Lifts you load, distances and timed holds chart your progress, with bests, an estimated 1-rep max and your max sets. Every exercise lists its past workouts.
- **Backup.** After each workout, one tap saves a copy to Files or iCloud Drive. Load it back on any phone.
- **Updates itself.** A new version downloads in the background and switches on at a quiet moment, never mid-workout.

## Your data

Workouts are stored on the phone, in the browser's own storage (IndexedDB). Nothing is uploaded, and this repo holds only the app and generic exercise names. `.gitignore` blocks training files and backups from being committed by accident.

Back up regularly: deleting the home screen app can delete its data.

## Put it on an iPhone

1. In GitHub, open Settings, then Pages, and deploy from the `main` branch, `/ (root)`.
2. Open the Pages link in Safari, tap Share, then **Add to Home Screen**.
3. Open it from the home screen icon (not from Safari), and load your training file from **Backup**.

## The training file

A plan comes in as a JSON file, loaded from **Backup**. A backup is the same format: plan, workouts, your own exercises and settings.

| Record | Holds |
| --- | --- |
| `plan` | One planned day: date, session type, and exercises with target sets. A set with no reps is a max set. `orig` keeps the first version if the day was edited |
| `sessions` | One workout: date, `planId`, exercises with their `target` and logged `sets`, effort and notes |
| `exercises` | Exercises you added. The built-in library is `data/exercises.json` |

- Weights are stored in kg. `lb: true` on an exercise only changes how it is shown and entered.
- Every record has a stable `id` and an `updatedAt` time. Loading a file merges by `id`, and the newer copy wins.

## Work on it

Run it locally, then open [localhost:8000](http://localhost:8000):

```bash
python3 -m http.server
```

Hard refresh after each edit.

Tests:
- **Checks:** open [localhost:8000/tests.html](http://localhost:8000/tests.html). Every check must pass. They only read, so they're safe to open on the phone.
- **Offline and updates:** `./test-updates.sh` runs the app in headless Google Chrome. It checks that the offline copy installs, a new version switches on by itself, it waits during a workout, and the app opens with no network.

Branches:
- `main` is live: GitHub Pages publishes it.
- `dev` collects finished features. Build each one on `feature/<name>` from `dev`, with a pull request into `dev`. Each release is a pull request from `dev` into `main`.

Each release to `main` raises `VERSION` in `sw.js` and gets a `v<VERSION>` tag and a GitHub Release. [CLAUDE.md](CLAUDE.md) has the full steps and the rules for changing the app.

## Credits

Fonts: Barlow and Barlow Semi Condensed, SIL Open Font License (`fonts/OFL.txt`).
