# Changelog

## 5.0.0 · Nearby places, food log, doctor's plan, shareable wins

Existing screens and features are unchanged. The new parts are added alongside them.

### New
- **Find my gym** (new tab). Finds gyms within 2 km using your location, asked for only when you tap the button. The location is not stored.
- **Stores near me** on each Refuel card. Shows shops near you that may sell that food. Stock is not checked; the app says so.
- **Food log** in Refuel, after you agree to it. Log meals with an approximate calorie value per serving. Totals are hidden by default and can be turned on in Profile → Show calorie totals.
- **Doctor's plan.** Paste the plan exactly as your doctor or dietitian gave it. It is shown as a daily checklist. The app does not change it.
- **My details (optional).** Weight, goal time and workout hours, saved only with your agreement, and deletable at any time.
- **Turn off and delete.** Switching the food log off deletes your meals, plan and details.
- **Achievements.** Earned for your first session, first lesson, path complete, 3/7/14/30-day streaks, and each level-up. Share from Hero with a card, or tick "Show in Circle". Cards show the achievement and level only, never weight, calories or health details.
- **Friends' wins** in Circle, showing only achievements a friend chose to share.
- **Sensei** can answer questions about your own food log, plan and details, if you have agreed. It sees only your data, never another user's.

### Server
- New routes: `/api/nearby`, `/api/nutrition`, `/api/nutrition/consent`, `/api/meals`, `/api/plan`, `/api/plan/check`, `/api/health`, `/api/achievements/:id/share|unshare`, `/api/feed`.
- Nearby search goes through the server (OpenStreetMap Overpass API, `OVERPASS_URL` can be changed). Results are cached for 10 minutes using a location rounded to about 100 m. Coordinates are not logged.
- Limits: 2000 meals, 4000-character plans, weight 20–400 kg, goal 1–60 months, workout hours 0–40 a week.

### Tests
- 51 API checks on the JSON file (49 on Postgres), including consent rules, totals, plan ticks, details ranges, sharing privacy, data deletion and nearby input checks.
- 59 browser checks on each backend.

### Honest limits
- The calorie values are approximate, one typical serving each. Replace them with a verified source (for example USDA FoodData Central) before showing them as facts.
- Store and gym data comes from OpenStreetMap, which may be incomplete or out of date. Opening hours and stock are not checked.
- A doctor's plan is saved as the user uploads it. Activeverse does not check that it is safe, and users should confirm it with their doctor before following it.

---

This pass keeps every feature from v1.0 and cleans up the interface, the data
model and a server crash. No new product scope was added.

## Fixed

- **Server crash.** A request with a malformed URL (for example `/%E0%A4%A`)
  threw an uncaught `URIError` and stopped the whole server. Malformed paths
  now return 400, and a safety net logs any other unexpected request error
  instead of exiting. A regression test covers this.
- **"Sessions this week" was a lifetime count.** It now counts only sessions
  from the last seven days, and the same number is what Sensei sees.
- **Timer drift.** Elapsed time is calculated from timestamps, so it stays
  correct when a browser tab is in the background and timers are throttled.
- **Kudos counter.** The count on a feed Kudos button never changed. It now goes
  up and down, and only the first Kudos awards the Circle XP.
- **Refuel tags did not match filters.** Some cards were tagged "Indian" in the
  filter but showed no Indian tag, and vice versa. Tags are now generated from
  the same categories as the filters.
- **Refuel missing from the mobile menu.** The bottom bar now has all six main
  destinations.
- **Mode/activity changes mid-session.** Changing mode during a session is now
  blocked, the same as changing activity.
- **Quest "+40 XP" label was misleading.** The movement quest is completed by
  any finished session, so it now says "Any session" rather than promising XP
  it does not award.
- **Stray active highlights.** Buttons such as "Start today's workout" were
  also being toggled as active navigation items. Only real navigation is
  highlighted now.

## Improved

- **Readability.** Labels and body text were 7–10px. The smallest text is now
  11px and body text is 13–14px. Secondary text colour was raised to meet
  WCAG AA contrast on the dark panels.
- **Home dashboard.** Added a "Your week" bar chart of active minutes for the
  last seven days. Stats, recent activity and the chart all read from one
  session log, so they always agree.
- **Quests are actionable.** Each quest row opens the right screen, and works
  with the keyboard (Enter/Space).
- **Accessibility.** Decorative icons are hidden from screen readers. Toggle
  switches, activity/mode choices, avatar and filter buttons expose their state
  (`aria-pressed`, `aria-checked`). The current page is marked with
  `aria-current`. Opening a dialog moves focus into it, and closing returns focus
  to where you were.
- **Share card.** Rounded corners work in browsers that lack the newer canvas
  API. "Share to Instagram" now waits for the card to finish before confirming.
- **Clipboard fallback.** If copying is blocked, the app says so rather than
  showing a long caption in a toast.
- **Reset.** Resetting during a session stops the timer and clears the chat.

## Data

- The local demo storage key changed to `activeverse-demo-state-v2` because the
  data model changed (sessions are now one log). Previously saved demo progress
  from v1.0 will not be carried over; the demo starts from the sample state.

## Not changed (deliberately)

- Grok model default (`grok-4.7`) and the xAI endpoint are unchanged. Check them
  against xAI's current documentation before a live demo.
- Still a frontend prototype: no real accounts, GPS, health data or social
  posting.

## Design system pass (v1.2)

Based on current dark-mode and fitness-app guidance (Apple HIG minimum body text
17pt, Material 3 body 14–16sp, WCAG 2.2 contrast 4.5:1, dark-mode typography
advice to avoid thin weights and pure white text):

- **Background:** near-black, slightly cool base (`#0e1117`) instead of deep
  navy; panels `#161b26`, `#1c2331`, `#232b3c`. Background glow reduced so the
  cards carry the contrast.
- **Text:** off-white `#eef1f7` (not pure white). Measured contrast: primary
  text 15.2:1, secondary text 6.3:1, all on the main panel colour.
- **Type scale:** 12px floor for labels and captions; 15px for body copy; 13px
  for secondary body. Headings unchanged in hierarchy.
- **Dark-mode typography:** medium weight (500) for body text, 1.5 line-height,
  +0.01em tracking, slight negative tracking on headings.

Still open (recommendations, not yet applied): reduce the number of accent
colours to one brand accent for actions and progress, with gold reserved for
rank and green/pink reserved for status and music.
