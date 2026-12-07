# Training Log

A personal, offline-first workout log. One user, installed on an iPhone from GitHub Pages with Add to Home Screen. Plain HTML, CSS and JavaScript: no framework, no build step, no third-party code at runtime. Keep it that way unless asked.

Act as a professional trainer when making product decisions. The app is used mid-set with tired hands: few taps, big targets, sensible defaults. Simple beats complete.

## Branches

- `main` is live. GitHub Pages publishes it, and the phone runs it.
- `dev` collects finished features.
- Build each feature on `feature/<name>` branched from `dev`, push it, and open a pull request into `dev` to review on GitHub. Release with a pull request from `dev` into `main`.
- Merge a pull request by fast-forwarding its target to its branch and pushing. GitHub then marks it merged, and `main`, `dev` and the feature share one straight history with no merge commits.
- Every release to `main` is a numbered version with a tag and a GitHub Release. Follow **Release** below.
- One feature at a time. Before any push, list exactly what will be pushed and wait for a yes. For a release, that list includes the tag and the GitHub Release.

## Rules

- **This repo is public.** Never commit training data, backups, health details, keys or tokens. `.gitignore` covers the usual file names.
- **Raise `VERSION` in `sw.js` in every release**, and add any new file to `FILES` there. Otherwise phones keep the old copy.
- **Never break saved data.** Workouts live only in IndexedDB on the phone. New fields must be optional, and old records must still open. Keep record `id`s stable and set `updatedAt` through `touch()`.
- Plan and log are separate: editing a planned day never changes a logged workout.
- Escape everything typed or imported with `esc()` before it goes into HTML.
- Write in American English: in the app, docs, comments and commit messages (color, meters, gray). Keep fixed names such as `aria-labelledby` as they are.
- Weights are stored in kg. `lb: true` on an exercise only changes display, entry and step size.
- Must work in iPhone Safari home screen mode: no vibration API, sound only after a tap, inputs at least 16px.

## Files

- `app.js`: storage, formatting, screens (`screens`), button actions (`acts`), import and export
- `styles.css`: plate colors mark session types (red lower A, blue upper A, yellow runs, green lower B, purple upper B, steel for anything else)
- `data/exercises.json`: 259 standardized exercises. `group` drives swap suggestions, `aka` drives search
- `sw.js`: offline copy of the app
- `tests.html` and `tests.js`: checks for the app's calculations. Not part of the offline copy
- `test-updates.sh`: checks the offline copy and automatic updates in headless Chrome

## Try it and test it

`python3 -m http.server`, then open `http://localhost:8000`. Hard refresh after edits.

- **Checks:** open `http://localhost:8000/tests.html`. Every check must pass. Add checks with every feature and fix. The page loads the real `app.js` but must stay read-only: never call `db.put`, `setMeta`, or an import that succeeds, because on GitHub Pages it shares storage with the real log.
- **Updates and offline:** `./test-updates.sh` (needs Google Chrome). Run it whenever `sw.js` or the update code in `app.js` changes, and before every release.
- **By hand,** at phone size, in light and dark: the screens a change touches, plus a full workout (start from the plan, log sets, finish, see it in History).

## Release

Releasing `dev` to `main`, in this order:

1. **Everything is on `dev`.** Each feature was reviewed and approved on its own branch first.
2. **Pick the version.** `VERSION` in `sw.js` is `major.minor.patch`, compared with what is live: patch for fixes only, minor if anything new was added, major only if old backups or saved data would stop opening (the rules forbid that). Raise it once per release, however many features it holds. Add any new file the app needs offline to `FILES`.
3. **Test the exact commit to be released,** with a fresh browser profile or port so old test data can't hide a problem:
   - `tests.html` shows every check passing.
   - A full workout from the plan: warm-ups, rest timer, a unit switch, finish, History.
   - Backup: save one, load it back, and load a backup from the live version. Old files must still open.
   - Light and dark mode, phone-sized window, each session color.
   - `./test-updates.sh` passes: the offline copy installs, a new version switches on by itself, waits during a workout, and the app opens with no network.
4. **Open the release pull request** from `dev` into `main`, titled `Release <VERSION>`, with the release notes as its description. List the commits going to `main`, the tag, and the release notes, and wait for a yes.
5. **Ship it:** fast-forward `main` to `dev` and push, which merges the pull request, then tag that commit `v<VERSION>` (annotated) and push the tag, then `gh release create v<VERSION>` with short notes in plain American English: what's new, what's fixed, anything to check on the phone.
6. **On the phone:** open the app with a signal. The new version downloads and switches on by itself at a quiet moment (never mid-workout) and says "Updated to the latest version". Check it works with your real log. Phones still on `1.0.0` must tap **Update** once, since that version only offers.

The first live copy counts as `1.0.0`; there is no tag for it.

## Roadmap, in order

Done in `v1.1.0`: rest timer, warm-up sets, purple for upper B, X to close pop-ups, automatic updates, plate calculator, your own exercises, progress per lift (notes imported as text are read with `readRaw()` when the numbers have a unit, shown as hollow dots, and listed when unclear), one-tap backup after each workout.

Done in `v1.2.0`: edit a workout in progress (drag to reorder, swap, remove with Undo), max sets in the plan and the log (a planned set with no reps; logged ones keep `max: true`), a new README.

Done in `v1.3.0`: bests and max sets for each lift, and charts only for lifts you load, distances and timed holds (notes read more patterns: a bare `@25` is kg unless the note says lb, `@25x2` is one in each hand, reps go with the heaviest weight; reps-only work, drills, stretches and sessions in minutes show History only).

Next, in order: load a new plan that replaces upcoming days you haven't logged, and a plan-format guide to give Claude when it writes a plan.

Decided: backups stay on the phone's share sheet (Save to Files, iCloud Drive), offered with one tap after each saved workout. A public static site cannot hold a secret key and iPhone web apps cannot sync while closed, so there is no automatic upload.
