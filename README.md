# Activeverse · Move. Level Up.

A mobile-first fitness app for **beginners**. It gives people a clear first step, a video lesson to follow, a streak to keep, and a character that levels up every 45 days.

**Version 2.0 (clickable prototype).** Open it on a phone or a narrow browser window. On a laptop it shows as a phone-sized column.

## Run it

Requirements: Node.js 20 or newer. The app itself has no npm dependencies (only the test browser, jsdom, is a dev dependency).

```bash
npm start
```

Then open **http://127.0.0.1:4173**. Create an account, then start with Lesson 1.

Locally, accounts and progress are saved to `data/activeverse.json`. For the live site, set `DATABASE_URL` to a Postgres database (see `DEPLOY.md`).

Settings live in `.env` (copy `.env.example`):

| Setting | What it does |
|---|---|
| `DATA_DIR` | Where the data file is stored |
| `DEMO_TOOLS` | `1` shows Next day / Jump to 45 days / Reset. Set `0` before launch. |
| `COOKIE_SECURE` | `1` when served over HTTPS |
| `XAI_API_KEY` | Optional. Turns on live Grok for Sensei. |

## What a new user sees

1. **Intro.** A short gaming-style opening: the logo, a character rising into view, then **PRESS START**. Skip is always available.
2. **Home.** One clear instruction: *today's mission*. Then the streak status, the character, and the beginner path.
3. **Train.** *Video lessons* (5 beginner workouts, in order) or a *workout timer* (5-minute starter, 15 minutes, or free).
4. **Hero.** The character's levels, the 45-day track, and how the streak works.
5. **Circle.** Buddies and kudos.
6. **Refuel.** Simple, filterable food ideas.

Sensei (the ✳ button) answers questions. Your profile and demo controls open from the avatar at the top left.

## Key rules (kept deliberately simple)

- **Streak:** log at least one session a day. Each new day adds one.
- **Rest-day shield:** one per week. Missing a single day keeps the streak.
- **Levels:** Beginner → Level 1 Trailblazer at 45 days → Level 2 Pathfinder at 90 → Level 3 Guardian at 135 → Level 4 Vanguard at 180 → Level 5 Legend at 225.
- **Levels never go down.** A long break restarts the day count, but the character keeps its level.
- **Lessons unlock in order.** Finishing one unlocks the next.
- There is no XP and no points. Your streak and level are the only scores.

## Video lessons

Lessons are embedded from YouTube using the privacy-enhanced domain (`youtube-nocookie.com`). Each lesson also has an **Open on YouTube** link, in case a video cannot be embedded.

Lesson list: `LESSONS` in `index.html`. Before a public launch:
- Watch each video in full and confirm that it suits beginners.
- Confirm the licence and permission to embed each one.
- Replace any video that is removed or restricted.

## Optional: live Sensei (Grok)

1. Copy `.env.example` to `.env` and add your own xAI key.
2. Restart with `npm start`. The Sensei sheet shows **Live · Grok**.

The key is only read by the server. It is never sent to the browser. `.env` is excluded by `.gitignore`. Check the model name and endpoint in `.env` against xAI's current documentation.

## Tests

```bash
npm test          # everything below
npm run test:unit # 12 rule checks: streaks, shield, levels, calendar
npm run test:api  # 39 API and security checks against a real server (JSON file)
npm run test:ui   # 45 browser checks: sign-up, lessons, friends, reset link, log in again
TEST_DATABASE_URL=postgres://... npm test   # run the API and browser tests on Postgres too
```

The tests start their own server with a temporary data folder, so they never touch real data.

## Files

- `index.html`: the whole app (styles, screens, script).
- `server.js`: static server and the optional Sensei proxy.
- `assets/logo.svg`: the Activeverse logo (use it for the app icon too).
- `assets/academy-cast.webp`: earlier concept art (kept for reference).
- `CHANGELOG.md`: what changed in each version.
- `PROJECT_OVERVIEW.md`, `PROTOTYPE_GUIDE.md`, `PITCH_ONE_PAGER.md`: product notes. These describe v1 and are being updated.

## Going live

See `DEPLOY.md`: Render blueprint (one click), Postgres, email with Resend, HTTPS, and a checklist before inviting users.

## Status

Working app for early testing. Not a medical product. The character art is a placeholder: commission final art and confirm the licence before release. The app does not include accounts, cloud sync, GPS or health data.
