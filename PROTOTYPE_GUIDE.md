> **Note:** This document describes version 1.x. Version 2.0 (mobile-first beginner app) is described in `README.md` and `CHANGELOG.md`.

# Prototype Walkthrough & Acceptance Checklist

## Recommended 5-minute walkthrough

### 1. Home
- [ ] Point out daily quests, rank, XP and journey days.
- [ ] Show the recent activity summary and friend preview.
- [ ] Explain that sample profile data is stored locally in the browser.

### 2. Train
- [ ] Select Run, Walk, Cycling, Gym, Yoga or Home Workout.
- [ ] Switch among Solo, Parallel Buddy and Quiet modes.
- [ ] Start the session timer.
- [ ] Pause and resume it once.
- [ ] Finish the session.

### 3. Post-workout Kudos
- [ ] Confirm that “You did very well!” appears after finishing a session.
- [ ] Verify that the card includes activity, duration and journey XP.
- [ ] Download the PNG card.
- [ ] Copy the caption.
- [ ] Test the device share sheet where supported, or the WhatsApp prepared-text shortcut.
- [ ] Explain that this prototype does not post directly into social accounts.

### 4. Circle
- [ ] Open a sample friend invitation.
- [ ] Trigger a Kudos reaction in the feed.
- [ ] Show team challenges and Parallel Mode preview.
- [ ] Show the shared listening-room concept; explain no music is streamed.

### 5. Journey
- [ ] Show current rank and XP progress.
- [ ] Show the rank ladder: Rookie → Trailblazer → Pathfinder → Guardian → Vanguard → Legend.
- [ ] Explain the flexible 45-day milestones and non-punitive rest-day design.

### 6. Refuel Quest
- [ ] Filter all, quick, vegetarian, egg-free and Indian meal ideas.
- [ ] Use “Surprise me with an idea”.
- [ ] Explain that meal suggestions are not calorie allowances or medical advice.

### 7. Sensei
- [ ] Try a demo prompt about food, feeling awkward or rank progression.
- [ ] If the Grok backend has been configured, verify that the header reports Grok Live and ask a simple question.

## Functional checks

- [ ] Desktop sidebar navigation works.
- [ ] Mobile bottom navigation works at a narrow viewport.
- [ ] Timer starts, pauses, resumes and finishes.
- [ ] XP and session summary update after a workout.
- [ ] Achievement PNG downloads and contains the current activity values.
- [ ] Food filters show only matching cards.
- [ ] Demo progress persists on refresh.
- [ ] Reset demo progress restores the sample starting state.
- [ ] App still works without internet when opened as a local file (except optional Grok).
- [ ] Server runs with `npm start` and reports Demo mode without an API key.

## Known prototype limits

- The timer is not a GPS or health measurement system.
- The friends, activity feed, circles, challenges and listening statuses are mock data.
- The share card uses data generated in the local browser.
- The share actions hand control to the user; no social account is logged in.
- Grok integration requires a separately supplied xAI API key and may incur usage charges.
