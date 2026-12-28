# Picka-Picka

Built by Jall Fiel.

Fair, balanced rotations for pickleball open play. A static site (HTML, CSS, JS) that runs on GitHub Pages, with live sync between phones through Gun.js.

## Put it on GitHub Pages

1. Create a repo and push everything in this folder (keep `.nojekyll`).
2. In the repo: **Settings → Pages → Build and deployment → Deploy from a branch**, pick `main` and `/ (root)`.
3. Open `https://<your-user>.github.io/<repo>/`.

It also runs locally from XAMPP at `http://localhost/projects/pickapicka/`. It needs https or localhost because it uses the browser's encryption, so opening `index.html` as a file won't work.

## Sync server (important for game night)

Phones talk through a Gun relay. Run your own on Render's free plan in a few clicks: see `relay/README.md` (the repo already has `render.yaml`). Then set `PRIMARY_RELAY` in `js/config.js`. The free community relays stay as backups.

## Installing on phones

- **Android (Chrome, Edge, Samsung Internet):** the **Install app** button opens the browser’s own install prompt. The splash screen is built from the manifest (icon + dark background).
- **iPhone / iPad:** Apple doesn’t allow an install prompt, so the button shows the Share → Add to Home Screen steps. Splash screens for every current iPhone and iPad size are in `assets/splash/`.
- Inside Messenger, Instagram and other in-app browsers, the button explains how to open the page in Safari or Chrome first.
- The button disappears once the app is installed or opened from the home screen.

## How it works

- Every change (add player, score, result, court change) is a small operation, signed by the device that made it and encrypted with the room key. Every phone replays the same list, so everyone sees the same courts.
- The room password is turned into the room key. Invite links carry the key, so link holders skip the password.
- Only hosts' operations count. The main host (who created the game) picks other hosts from the People tab and can hand over the main host role.
- Games close when a host ends them, or automatically 12 hours after they started.

## Matchmaking

- Whoever has played the fewest games goes on first, then whoever has waited longest. Late arrivals and people back from a break start level with the current fewest, so they play next but don't jump the line all night.
- Doubles teams are split so the skill totals are as close as possible, avoiding repeat partners, the same partner as last game, and the exact same four players in a row.
- **Winners stay** keeps the winning team on court against the next challengers (picked to match their level), up to the "most wins in a row" limit.
- Short of four players, a doubles court either waits or plays singles in the meantime (game settings).

## Files

- `js/engine.js` match engine (pure, no network)
- `js/sync.js` Gun.js rooms, passwords, invite links, presence
- `js/app.js` screens and interactions
- `js/sprites.js` the animated rallies
- `sw.js` offline support. Bump `VERSION` when you deploy changes.
