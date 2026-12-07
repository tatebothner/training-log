# Training Log

A personal, offline-first workout log. One user, installed on an iPhone from GitHub Pages with Add to Home Screen. Plain HTML, CSS and JavaScript: no framework, no build step, no third-party code at runtime. Keep it that way unless asked.

Act as a professional trainer when making product decisions. The app is used mid-set with tired hands: few taps, big targets, sensible defaults. Simple beats complete.

## Branches

- `main` is live. GitHub Pages publishes it, and the phone runs it.
- `dev` collects finished features.
- Build each feature on `feature/<name>` branched from `dev`. Merge to `dev` when approved, then `dev` to `main` to release.
- Publish every release to `main` as a version: tag the `main` commit `v<VERSION>`, matching `VERSION` in `sw.js`, and create a GitHub Release with short plain-language notes on what changed since the last one. `VERSION` is `major.minor.patch`: raise patch for fixes only, minor for new features, major only if old backups or saved data stop opening (which the rules below forbid). The first live copy counts as `1.0.0`; the rest timer release is `v1.1.0`.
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

## Try it

`python3 -m http.server`, then open `http://localhost:8000`. Hard refresh after edits. Check a phone-sized window, light and dark, with the network off. There is no test suite in the repo yet.

## Roadmap, in order

1. Rest timer: built on `feature/rest-timer`, waiting for review
2. Warm-up sets: ramp up to the day's working weight
3. Plate calculator: plates per side, kg and lb
4. Add your own exercises from the Exercises tab, with category, unit and per-side. Creating one by name already works while logging
5. Progress view: a chart per lift, and baseline tests against retests. Imported workouts hold text in `raw`, not structured sets, so decide how to chart them
6. Automatic backup when the phone is online. Needs a decision first: where backups go and how the phone signs in. A public static site cannot hold a secret key, and iPhone web apps cannot sync while closed
