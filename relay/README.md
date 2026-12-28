# Picka-Picka sync server

A tiny Gun relay that passes encrypted game updates between phones.

## Deploy on Render (free)

1. Push the whole Picka-Picka folder to a GitHub repo (the same repo you use for GitHub Pages).
2. Sign in at render.com with GitHub.
3. **New → Blueprint**, pick the repo, then **Apply**. Render reads `render.yaml` and builds this folder.
4. When it says *Live*, copy the URL, e.g. `https://picka-picka-relay.onrender.com`.
5. Open `js/config.js` and set `PRIMARY_RELAY` to that URL plus `/gun`, then push again.

## What to expect on the free plan

- It sleeps after 15 minutes with nobody connected and takes about a minute to wake. The app wakes it on launch and shows "Connecting" meanwhile.
- It forgets everything when it sleeps or restarts. The app is built for that: every phone keeps its own copy and re-sends it when the server comes back.
- `.github/workflows/keep-awake.yml` pings it every 5 minutes around the clock, so it doesn't fall asleep. It reads the address from `js/config.js`. The app also pings every 10 minutes while open.
- Running 24/7 uses about 744 of the 750 free hours in a 31-day month, so keep this as your only free Render web service.
- GitHub turns off scheduled jobs in a public repo after 60 days without commits. If that happens, re-enable it in the repo's Actions tab.

## Run anywhere else

`npm install && npm start` (uses `PORT`, default 8765).
