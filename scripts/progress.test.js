'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const p = require('../lib/progress');

const fresh = () => p.newProgress();

test('level thresholds: 44 days is Beginner, 45 is Level 1', () => {
  assert.equal(p.levelFor(0), 0);
  assert.equal(p.levelFor(44), 0);
  assert.equal(p.levelFor(45), 1);
  assert.equal(p.levelFor(89), 1);
  assert.equal(p.levelFor(90), 2);
  assert.equal(p.levelFor(225), 5);
  assert.equal(p.levelFor(9999), 5, 'never goes beyond the top level');
});

test('first session starts a streak at 1', () => {
  const pr = fresh();
  const r = p.applySession(pr, { today: '2026-03-01', minutes: 15, label: 'x' });
  assert.equal(pr.streak, 1);
  assert.equal(pr.lastActive, '2026-03-01');
  assert.equal(r.leveledUp, null);
});

test('two sessions on one day count as one streak day', () => {
  const pr = fresh();
  p.applySession(pr, { today: '2026-03-01', minutes: 5, label: 'a' });
  p.applySession(pr, { today: '2026-03-01', minutes: 5, label: 'b' });
  assert.equal(pr.streak, 1);
  assert.equal(pr.log.length, 2, 'both sessions are still logged');
});

test('consecutive days grow the streak, including across month and year ends', () => {
  const pr = fresh();
  p.applySession(pr, { today: '2026-12-31', minutes: 5, label: 'a' });
  p.applySession(pr, { today: '2027-01-01', minutes: 5, label: 'b' });
  assert.equal(pr.streak, 2);
  // A separate run across the end of February in a non-leap year (2027).
  const feb = fresh();
  p.applySession(feb, { today: '2027-02-27', minutes: 5, label: 'c' });
  p.applySession(feb, { today: '2027-02-28', minutes: 5, label: 'd' });
  p.applySession(feb, { today: '2027-03-01', minutes: 5, label: 'e' });
  assert.equal(feb.streak, 3, 'Feb 28 to Mar 1 is one day in a non-leap year (no streak reset)');
  // A 2028 leap year: Feb 29 exists, so Feb 28 to Mar 1 skips a day. The shield covers it.
  const leap = fresh();
  p.applySession(leap, { today: '2028-02-28', minutes: 5, label: 'f' });
  const r = p.applySession(leap, { today: '2028-03-01', minutes: 5, label: 'g' });
  assert.equal(leap.streak, 2);
  assert.equal(r.usedShield, true, 'Feb 29 was missed, so the shield applies');
});

test('a missed day is covered by the weekly shield, once per week', () => {
  const pr = fresh();
  // Monday 2026-03-02 and Wednesday 2026-03-04 are in the same week; Tuesday was missed.
  p.applySession(pr, { today: '2026-03-02', minutes: 5, label: 'a' });
  const r1 = p.applySession(pr, { today: '2026-03-04', minutes: 5, label: 'b' });
  assert.equal(r1.usedShield, true);
  assert.equal(pr.streak, 2, 'shield keeps the streak alive');
  // Next week: Monday 2026-03-09 and Wed 2026-03-11 (Tue missed again) — shield is available again.
  p.applySession(pr, { today: '2026-03-09', minutes: 5, label: 'c' });
  const r2 = p.applySession(pr, { today: '2026-03-11', minutes: 5, label: 'd' });
  assert.equal(r2.usedShield, true, 'new week gives a new shield');
});

test('a second missed day in the same week resets the streak to 1', () => {
  const pr = fresh();
  p.applySession(pr, { today: '2026-03-02', minutes: 5, label: 'a' });
  p.applySession(pr, { today: '2026-03-04', minutes: 5, label: 'b' }); // uses shield
  const r = p.applySession(pr, { today: '2026-03-06', minutes: 5, label: 'c' }); // Thu after Wed: gap 2, shield used
  assert.equal(r.usedShield, false);
  assert.equal(pr.streak, 1);
});

test('settleStreak resets long gaps but never lowers the level', () => {
  const pr = fresh();
  pr.streak = 50; pr.level = 1; pr.lastActive = '2026-03-01';
  const reset = p.settleStreak(pr, '2026-03-10');
  assert.equal(reset, true);
  assert.equal(pr.streak, 0);
  assert.equal(pr.level, 1, 'level is kept after a long break');
});

test('settleStreak keeps the streak when the shield can still cover a single missed day', () => {
  const pr = fresh();
  pr.streak = 20; pr.lastActive = '2026-03-02';
  assert.equal(p.settleStreak(pr, '2026-03-04'), false);
  assert.equal(pr.streak, 20);
});

test('reaching 45 days levels the character up exactly once', () => {
  const pr = fresh();
  let ups = [];
  for (let i = 0; i < 46; i++) {
    const today = p.addDays('2026-01-01', i);
    const r = p.applySession(pr, { today, minutes: 5, label: 'd' + i });
    if (r.leveledUp) ups.push([i + 1, r.leveledUp]);
  }
  assert.deepEqual(ups, [[45, 1]], 'level 1 unlocks on day 45 and only once');
  assert.equal(pr.level, 1);
});

test('log is capped at MAX_LOG entries, newest first', () => {
  const pr = fresh();
  for (let i = 0; i < p.MAX_LOG + 5; i++) p.applySession(pr, { today: p.addDays('2026-01-01', i), minutes: 1, label: 'n' + i });
  assert.equal(pr.log.length, p.MAX_LOG);
  assert.equal(pr.log[0].label, 'n' + (p.MAX_LOG + 4));
});

test('lessons unlock strictly in order', () => {
  const lessons = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  const pr = fresh();
  assert.equal(p.lessonOpen(pr, 0, lessons), true);
  assert.equal(p.lessonOpen(pr, 1, lessons), false);
  pr.lessonsDone.push('a');
  assert.equal(p.lessonOpen(pr, 1, lessons), true);
  assert.equal(p.lessonOpen(pr, 2, lessons), false);
});

test('date helpers are safe and calendar-correct', () => {
  assert.equal(p.isDateKey('2026-02-30'), true, 'format is valid; server validates real days via Intl');
  assert.equal(p.isDateKey('26-1-1'), false);
  assert.equal(p.isDateKey(null), false);
  assert.equal(p.addDays('2024-02-28', 1), '2024-02-29', 'leap day');
  assert.equal(p.weekKey('2026-03-04'), '2026-03-02', 'Wednesday maps to its Monday');
  assert.equal(p.weekKey('2026-03-01'), '2026-02-23', 'Sunday belongs to the week starting the Monday before');
});
