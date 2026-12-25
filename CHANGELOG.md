# Changelog

## 4.0.0 · Live-ready: Postgres, email, real friends, deployment

### New
- **Postgres database** for the live site (set `DATABASE_URL`). The JSON file remains for local development. Both backends pass the same 39 API checks and 45 browser checks.
- **Email verification** on sign-up, with resend. Confirmed status shows on the profile, and a banner reminds unconfirmed users.
- **Forgot password and reset.** The emailed link works once and expires after one hour. Changing a password signs out every device.
- **Real friends.** Each user has a friend code. Friendships are mutual, and friends can be removed. Kudos are delivered to the friend's own account, one per friend per day, and show under "Kudos for you".
- **Privacy in the Circle.** A friend's streak and level are only shown if they choose to share them.
- **Health check** at `/healthz`, reporting the database in use.
- **Deployment files:** `render.yaml` (one-click Render blueprint with Postgres), `Dockerfile`, and `DEPLOY.md`.
- **Production safety:** the server will not start in production without a database, an email key, an HTTPS address, and demo tools turned off.
- **Email outbox for tests.** Tests read the emails the server would send, so the full verification and reset flows are tested.

### Changed
- Friend accounts replace the fixed "buddies" list. Circle is no longer demo data.
- Account data is stored as one document per user, with row locks in Postgres so concurrent requests cannot overwrite each other.
- Sensei context and limits are unchanged, but it is now only reached from the server.
- Test suite: `npm test` runs unit, API and browser tests. `TEST_DATABASE_URL` runs the API and browser tests on Postgres.

### Fixed
- After a password reset, the sign-in sheet reopens in "Log in" mode (it previously defaulted to "Create account").
- A test-found issue: sessions and friend lists are now cleaned up when an account is deleted.

### Still needed from you (cannot be done from this environment)
- Accounts: hosting (Render), email (Resend), GitHub, and optionally a domain.
- Choose the live AI provider and give its key only to the hosting dashboard.
- Privacy policy, terms of use, and any age checks required where you launch.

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
