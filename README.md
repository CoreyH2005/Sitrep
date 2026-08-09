# SITREP — Personal Command Suite

Live at: https://coreyh2005.github.io/Sitrep/

Two screens:
- `command.html` — trading combine accounts, HUD, countdowns
- `ops.html` — Daily Tracker embed, session clock, voice control

## Running it

Just open the URLs above in two browser windows, one per monitor,
press F11 on each for fullscreen. No local server needed — this is
a live HTTPS site, so microphone access for voice control works
natively without any workaround.

## Making changes

This is deployed via GitHub Pages from the `main` branch. Any push
to `main` goes live within about a minute — just refresh the page.

## Data

- Trading account state, sessions, log entries: browser localStorage,
  synced across devices via Firebase Realtime Database (see
  `shared/sync.js`)
- Daily habits/planner: embedded from the separate Daily-Tracker repo,
  its own data store
- Shared source of truth: AOSB and Sandhurst countdown dates, synced
  via the `/sitrep/aosbDate` and `/sitrep/sandhurstDate` keys

## Security

Firebase Realtime Database is locked to an allowlist of specific
device UIDs (Firebase Anonymous Auth + a UID allowlist checked in
security rules). Adding a new device: open it once, copy its "DEVICE"
ID from the top-right of either screen, add it as a child under
`/allowedUids` in the Firebase Console's Data tab with value `true`.
No rules redeploy needed.
