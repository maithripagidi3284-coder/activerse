'use strict';

/**
 * Activeverse progress rules. Pure functions only: no I/O, no clock.
 * Every date is a 'YYYY-MM-DD' string in the user's own timezone, computed on the server.
 */

const DAYS_PER_LEVEL = 45;
const LEVEL_NAMES = ['Beginner', 'Trailblazer', 'Pathfinder', 'Guardian', 'Vanguard', 'Legend'];
const MAX_LOG = 60;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function isDateKey(value) {
  return typeof value === 'string' && DATE_RE.test(value) && !Number.isNaN(Date.parse(value + 'T00:00:00Z'));
}

function dayDiff(a, b) {
  return Math.round((Date.parse(a + 'T00:00:00Z') - Date.parse(b + 'T00:00:00Z')) / 86400000);
}

function addDays(key, n) {
  return new Date(Date.parse(key + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10);
}

// Monday of the week containing `key`. The rest-day shield resets every Monday.
function weekKey(key) {
  const dayOfWeek = (new Date(Date.parse(key + 'T00:00:00Z')).getUTCDay() + 6) % 7;
  return addDays(key, -dayOfWeek);
}

function levelFor(streak) {
  return Math.min(LEVEL_NAMES.length - 1, Math.floor(streak / DAYS_PER_LEVEL));
}

function newProgress() {
  return { streak: 0, level: 0, lastActive: null, shieldWeek: null, lessonsDone: [], log: [], kudosSent: {}, kudosReceived: [], achievements: [] };
}

function shieldAvailable(progress, today) {
  return progress.shieldWeek !== weekKey(today);
}

/**
 * Run before any read or write. If the user has been away too long and the shield
 * cannot cover it, the day count restarts. The character level is never lowered.
 * Returns true when the streak was reset (so the caller can persist it).
 */
function settleStreak(progress, today) {
  if (!isDateKey(progress.lastActive) || progress.streak === 0) return false;
  const gap = dayDiff(today, progress.lastActive);
  const covered = gap <= 1 || (gap === 2 && shieldAvailable(progress, today));
  if (covered) return false;
  progress.streak = 0;
  return true;
}

/**
 * Record one session on `today`. Several sessions on one day count as one streak day.
 * Returns { usedShield, leveledUp } where leveledUp is the new level number or null.
 */
function applySession(progress, { today, minutes, label }) {
  const gap = isDateKey(progress.lastActive) ? dayDiff(today, progress.lastActive) : null;
  let usedShield = false;

  if (gap === null) {
    progress.streak = 1;
    progress.lastActive = today;
  } else if (gap === 0) {
    // Already active today: the streak does not grow twice.
  } else if (gap < 0) {
    // Should not happen with server-side dates, but never move the streak backwards.
  } else if (gap === 1) {
    progress.streak += 1;
    progress.lastActive = today;
  } else if (gap === 2 && shieldAvailable(progress, today)) {
    progress.streak += 1;
    progress.shieldWeek = weekKey(today);
    progress.lastActive = today;
    usedShield = true;
  } else {
    progress.streak = 1;
    progress.lastActive = today;
  }

  progress.log.unshift({ date: today, minutes, label });
  progress.log = progress.log.slice(0, MAX_LOG);

  let leveledUp = null;
  const newLevel = levelFor(progress.streak);
  if (newLevel > progress.level) {
    progress.level = newLevel;
    leveledUp = newLevel;
  }
  return { usedShield, leveledUp };
}

// Lessons unlock in order: lesson i is open once lesson i-1 is done.
function lessonOpen(progress, index, lessons) {
  if (index === 0) return true;
  if (progress.lessonsDone.includes(lessons[index].id)) return true;
  return progress.lessonsDone.includes(lessons[index - 1].id);
}

module.exports = {
  DAYS_PER_LEVEL, LEVEL_NAMES, MAX_LOG,
  isDateKey, dayDiff, addDays, weekKey, levelFor,
  newProgress, settleStreak, applySession, lessonOpen, shieldAvailable
};
