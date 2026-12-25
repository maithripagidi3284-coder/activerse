'use strict';

/**
 * Achievements a user can earn and choose to share. Card text never includes
 * weight, calories, health details or location.
 */

const bestStreakNote = 'Three days in a row. Momentum is building.';

const DEFINITIONS = [
  { id: 'first-session', title: 'First session done', detail: 'You showed up. That is the hardest part.', earned: (c) => c.sessions >= 1 },
  { id: 'first-lesson', title: 'First lesson finished', detail: 'You learned a new workout and finished it.', earned: (c) => c.lessons >= 1 },
  { id: 'path-complete', title: 'Beginner path complete', detail: 'Every lesson done. You built a real foundation.', earned: (c) => c.lessons >= c.totalLessons && c.totalLessons > 0 },
  { id: 'streak-3', title: '3-day streak', detail: bestStreakNote, earned: (c) => c.streak >= 3 },
  { id: 'streak-7', title: '7-day streak', detail: 'A full week of showing up.', earned: (c) => c.streak >= 7 },
  { id: 'streak-14', title: '14-day streak', detail: 'Two weeks strong. This is becoming a habit.', earned: (c) => c.streak >= 14 },
  { id: 'streak-30', title: '30-day streak', detail: 'A whole month of consistency.', earned: (c) => c.streak >= 30 },
  { id: 'level-1', title: 'Level 1 · Trailblazer', detail: 'Your character levelled up after 45 days.', earned: (c) => c.level >= 1 },
  { id: 'level-2', title: 'Level 2 · Pathfinder', detail: 'Your character levelled up again.', earned: (c) => c.level >= 2 },
  { id: 'level-3', title: 'Level 3 · Guardian', detail: 'Another level reached.', earned: (c) => c.level >= 3 },
  { id: 'level-4', title: 'Level 4 · Vanguard', detail: 'Another level reached.', earned: (c) => c.level >= 4 },
  { id: 'level-5', title: 'Level 5 · Legend', detail: 'The top level. Incredible.', earned: (c) => c.level >= 5 }
];

// Adds any newly earned achievements to the user's list. Returns the new ones.
function grantNew(progress, context, now = new Date()) {
  progress.achievements = progress.achievements || [];
  const have = new Set(progress.achievements.map(a => a.id));
  const fresh = [];
  for (const def of DEFINITIONS) {
    if (have.has(def.id) || !def.earned(context)) continue;
    const item = { id: def.id, title: def.title, detail: def.detail, at: now.toISOString(), shared: false };
    progress.achievements.push(item);
    fresh.push(item);
  }
  return fresh;
}

module.exports = { DEFINITIONS, grantNew };
