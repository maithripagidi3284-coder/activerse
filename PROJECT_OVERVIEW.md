> **Note:** This document describes version 1.x. Version 2.0 (mobile-first beginner app) is described in `README.md` and `CHANGELOG.md`.

# Activeverse — Product Overview

## Product vision

**Activeverse is a gamified social fitness companion where real-life movement powers an original character journey.** It brings activity tracking concepts, supportive community, refuelling discovery and conversational assistance together without making the interface feel like a collection of separate apps.

## Problem to explore

Fitness apps can feel performance-first or isolating for people who are new to exercise, feel awkward exercising around others, or struggle to stay motivated. People may also use separate tools for workout logging, gym routines, nutrition ideas, social accountability and encouragement.

Activeverse tests whether a single, friendly experience can make movement feel more approachable, social and rewarding.

## Primary product pillars

1. **Move:** Activity selection, simple session timer, gym and outdoor activity concepts.
2. **Connect:** Parallel Mode, private circles, Kudos, group goals and shared listening-room concept.
3. **Progress:** XP, original character ranks, chapter missions, milestones and personal summaries.
4. **Refuel:** Food discovery with quick, vegetarian, egg-free and Indian meal filters.
5. **Understand:** Sensei assistant for activity context, beginner questions and meal ideas.

## Navigation model

The prototype uses six destinations:

| Destination | Main job | Included content |
|---|---|---|
| Home | Orient the user | Daily quests, activity snapshot, recent sessions, friend activity and refuel teaser |
| Train | Start movement | Run, walk, cycling, gym, yoga, home workout; Solo, Parallel Buddy and Quiet modes |
| Circle | Reduce isolation | Friends, invitations, Kudos, team challenges and music-sharing concept |
| Journey | Make consistency visible | Rank path, XP, character unlocks, chapter and 45-day milestone track |
| Refuel Quest | Make food discovery inviting | Familiar meal ideas, dietary preference filters and surprise suggestion |
| Sensei | Help users understand and plan | Context-aware assistant with a local demo mode and optional Grok backend |

Profile and privacy controls are accessible through the settings icon, rather than becoming another primary navigation item.

## Signature differentiators

### 1. Parallel Mode

A low-pressure shared session for people who want company but do not need to move at the same pace or talk continuously. It can work for a trusted friend, family member or small group. A future version could support invite links, private session presence and optional check-ins.

### 2. Original character progression

XP and cosmetics are earned through participation, completing personal missions and encouraging others. Rank names in the prototype:

- Rookie
- Trailblazer
- Pathfinder
- Guardian
- Vanguard
- Legend

The 45-day journey has milestones at days 7, 14, 21, 30 and 45. These represent journey milestones, not a demand for 45 consecutive workout days. Planned rest days and missed days do not reset the user's accumulated progress.

### 3. Post-workout Kudos card

Every finished sample workout opens a celebratory card:

**“You did very well!”**

The card can show activity type, duration, earned journey XP and current rank. Users can download a share image, copy a caption, use their device's share sheet or open WhatsApp with prepared text. External social posts remain user-controlled. Direct account posting is not part of the prototype.

### 4. Refuel Quest

Food recommendations are framed as enjoyable, practical options rather than calories “earned” through exercise. The prototype includes Indian and familiar meals, ingredient descriptions and filters for quick, vegetarian and egg-free options. A future version could add user-configured allergies, food preferences and a verified food data source, with clear limits on automated advice.

### 5. Sensei AI

Sensei uses a demo response engine unless an owner configures the optional backend. The backend forwards messages to xAI's Responses API and keeps the API key server-side. It receives a small summary of demo app state, not a full health profile. A production version needs explicit data consent, careful retention controls, abuse prevention and clear medical boundaries.

## Prototype scope

### Implemented interactions
- Responsive desktop and mobile navigation.
- Activity selection and Solo / Parallel Buddy / Quiet mode.
- Start, pause and finish controls with a live timer.
- Local XP, session count, journey days and recent activity updates.
- Post-workout achievement preview and locally generated PNG card.
- Copy caption, native device share where supported, and WhatsApp share text.
- Friend Kudos reactions, invitation preview, group challenge preview and listening-room preview.
- Rank display, XP progress and 45-day milestone visualization.
- Food filtering and random meal suggestion.
- Sensei sample chat; optional xAI server integration.
- Sample profile avatar selection, privacy toggle preview and reset.

### Not implemented
- GPS tracking, maps, elevation, pace, heart rate or calorie measurement.
- User authentication, cloud database, real friends, real group memberships or moderation.
- Music playback or synchronized music streaming.
- Live posting to social network accounts.
- Food recognition, nutrient database, personalized dietary assessment or medical advice.
- Wearable or phone health platform integration.
- Push notifications or background tracking.

## Product principles

- **Approachable:** A new user should know what to do next without reading a manual.
- **Detailed, not cluttered:** Keep the primary navigation to a handful of clear destinations; reveal deeper controls inside each area.
- **Supportive:** Celebrate showing up, not outperforming other people.
- **Private by default:** Do not reveal location, routes or activity details without explicit user choice.
- **Transparent:** Label simulated, measured and estimated data distinctly.
- **Original IP:** Use original characters, environments and music identity rather than unlicensed anime properties.
- **Age-inclusive safety:** Avoid body comparisons, restrictive calorie targets, shame-based streak mechanics and dangerous exercise encouragement.

## Suggested next phase after concept validation

1. Interview prospective users about motivation, social comfort and preferred activity types.
2. Test the prototype's main flow: open app → choose activity → finish session → Kudos share → invite a buddy → view progress.
3. Choose the first platform and technical stack.
4. Define the data model and account/privacy rules.
5. Build a secure activity logging backend before adding real GPS or health integrations.
6. Evaluate music provider terms and social platform sharing constraints before promising integrations.
7. Add an AI assistant only after user consent, API cost controls, safety evaluation and data boundaries are designed.
