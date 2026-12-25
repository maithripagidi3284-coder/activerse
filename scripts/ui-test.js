'use strict';
// End-to-end browser test: the real page runs in a simulated browser and talks to a real server.
// Runs on the JSON file by default; set TEST_DATABASE_URL to run on Postgres.
// Setup once:  npm i -D jsdom    Run:  npm run test:ui
const fs = require('node:fs');
const path = require('node:path');
const { startServer, randomPort, latestEmail, tokenFrom } = require('./harness');

let JSDOM;
try { ({ JSDOM } = require('jsdom')); }
catch { console.error('Install jsdom first:  npm i -D jsdom'); process.exit(2); }

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
let passed = 0, failed = 0;
const check = (name, cond, extra = '') => {
  if (cond) passed++; else failed++;
  console.log((cond ? 'PASS' : 'FAIL') + '  ' + name + (extra ? '  [' + extra + ']' : ''));
};
const wait = (ms) => new Promise(r => setTimeout(r, ms));
async function until(fn, ms = 4000) {
  const end = Date.now() + ms;
  while (Date.now() < end) { try { if (fn()) return true; } catch (_) {} await wait(25); }
  return false;
}

// A browser-like fetch that carries the session cookie, the way a real browser does.
function makeShim(base) {
  let jar = '';
  return async (url, opts = {}) => {
    const headers = { ...(opts.headers || {}) };
    if (jar) headers.cookie = jar;
    const r = await fetch(base + url, { method: opts.method || 'GET', headers, body: opts.body });
    const set = r.headers.getSetCookie ? r.headers.getSetCookie() : [r.headers.get('set-cookie')].filter(Boolean);
    for (const c of set) {
      const pair = c.split(';')[0];
      if (pair.startsWith('av_session=')) jar = pair === 'av_session=' ? '' : pair;
    }
    return { ok: r.ok, status: r.status, json: () => r.json() };
  };
}

function bootPage(base, pathWithQuery = '/') {
  const dom = new JSDOM(html, {
    runScripts: 'dangerously', url: base + pathWithQuery, pretendToBeVisual: true,
    beforeParse(w) {
      w.scrollTo = () => {};
      w.HTMLElement.prototype.scrollIntoView = () => {};
      w.fetch = makeShim(base);
      w.HTMLCanvasElement.prototype.getContext = () => null; // jsdom has no canvas; sparkles are optional
      w.navigator.clipboard = { writeText: async () => {} };
    }
  });
  const w = dom.window, d = w.document;
  return {
    dom, w, d,
    $: (s) => d.querySelector(s),
    $$: (s) => [...d.querySelectorAll(s)],
    text: (s) => (d.querySelector(s) ? d.querySelector(s).textContent : ''),
    click: (el) => el.dispatchEvent(new w.MouseEvent('click', { bubbles: true })),
    type: (el, v) => { el.value = v; },
    submit: (form) => form.dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true })),
    key: (k) => d.dispatchEvent(new w.KeyboardEvent('keydown', { key: k, bubbles: true }))
  };
}

(async () => {
  const srv = await startServer(randomPort());
  const base = srv.base;
  const api = makeShim(base);
  const stamp = Date.now();

  // A second account, created directly through the API, to be the friend.
  const benEmail = `ben${stamp}@example.com`;
  const benShim = makeShim(base);
  const benSignup = await (await benShim('/api/auth/signup', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: 'Ben', email: benEmail, password: 'pass-word-ben', timezone: 'UTC' }) })).json();
  const benCode = benSignup.me.user.code;

  const p = bootPage(base);
  const { $, $$, text, click, type, submit, key } = p;

  await until(() => $('#skipIntro'));
  check('intro is shown on open', !$('#intro').classList.contains('leave'));
  click($('#skipIntro'));
  await until(() => $('#authSheet').classList.contains('show'));
  check('a new visitor is asked to sign in', $('#authSheet').classList.contains('show'));
  key('Escape');
  check('sign-in sheet cannot be dismissed with Escape', $('#authSheet').classList.contains('show'));

  // ---- Sign up ----
  const email = 'maya' + stamp + '@example.com';
  type($('#authName'), 'Maya');
  type($('#authEmail'), email);
  type($('#authPassword'), 'pass-word-123');
  submit($('#authForm'));
  await until(() => !$('#authSheet').classList.contains('show'));
  check('sign-up signs the user in and shows the app', !$('#authSheet').classList.contains('show') && $('#app').hidden === false);
  check('home greets the user by first name', text('#homeGreeting').includes('Maya'), text('#homeGreeting'));
  check('a new account starts at streak 0', text('#topStreakNum') === '0');
  check('the banner invites the first session', text('#statusBanner').includes('Start your streak today'));
  check('today\'s mission is lesson 1', text('#missionCard').includes('Lesson 1'));
  check('lesson 2 is locked at the start', $$('#lessonList .lesson[disabled]').length === 4);
  check('an unconfirmed email shows the confirm banner', !$('#verifyBanner').hidden);

  // ---- Lesson flow ----
  click($('#lessonList .lesson:not([disabled])'));
  check('lesson opens the privacy-enhanced YouTube player', $('#lessonFrame').src.startsWith('https://www.youtube-nocookie.com/embed/cbKkB3POqaY'));
  click($('#lessonDone'));
  await until(() => text('#topStreakNum') === '1');
  check('finishing lesson 1 starts the streak at 1', text('#topStreakNum') === '1');
  check('lesson 2 unlocks after lesson 1', $$('#lessonList .lesson:not([disabled])').length === 2);
  check('the path shows lesson 1 as done', $('#pathSteps .step.done') !== null);

  // ---- Workout timer ----
  click($('.seg [data-tab="timer"]'));
  click($('[data-preset="300"]'));
  click($('#timerStart'));
  check('starting a session shows the pause and finish controls', !$('#timerRunControls').hidden);
  click($('#timerFinish'));
  await until(() => $('#doneSheet').classList.contains('show'));
  check('finishing a session opens the well-done sheet', $('#doneSheet').classList.contains('show'));
  click($('#doneSheet [data-close]'));

  // ---- Circle: real friends ----
  click($('.tabbar [data-go="circle"]'));
  check('Circle shows your friend code', text('#myCode').length === 8 && text('#myCode') !== '--------');
  type($('#friendCode'), 'ZZZZZZZZ');
  submit($('#addFriendForm'));
  await until(() => $('#friendError').textContent.length > 0);
  check('an unknown friend code is explained', $('#friendError').textContent.includes('No one has that code'), $('#friendError').textContent);
  type($('#friendCode'), benCode);
  submit($('#addFriendForm'));
  await until(() => $('#friendList').textContent.includes('Ben'));
  check('adding a friend by code shows them in the Circle', $('#friendList').textContent.includes('Ben'));
  check('friend count updates', text('#friendCount') === '1');
  check('a private friend\'s progress is not shown', $('#friendList').textContent.includes('Keeps their progress private'));
  click($('[data-kudos]'));
  await until(() => $('[data-kudos]') && $('[data-kudos]').disabled);
  check('kudos to a friend show as sent today, and cannot be sent twice', $('[data-kudos]').disabled && $('[data-kudos]').textContent.includes('Sent today'));
  const benInbox = await (await benShim('/api/me')).json();
  check('the friend actually receives the kudos', benInbox.progress.kudosReceived.length === 1 && benInbox.progress.kudosReceived[0].from === 'Maya');

  // ---- Refuel ----
  click($('.tabbar [data-go="refuel"]'));
  check('refuel lists all 9 ideas', $$('#foodList .food').length === 9);
  click($('#foodFilters [data-filter="indian"]'));
  check('the Indian filter shows only Indian ideas', $$('#foodList .food').length === 4 && $$('#foodList .food').every(f => f.textContent.includes('Indian')));

  // ---- Sensei (demo replies: no key set) ----
  click($('#openSensei'));
  check('Sensei opens with a greeting', $$('#chatMessages .bubble.bot').length >= 1);
  type($('#chatInput'), 'I am a beginner');
  submit($('#chatForm'));
  await until(() => $$('#chatMessages .bubble.bot').length >= 2, 3000);
  check('Sensei answers a beginner question', $('#chatMessages').textContent.includes('Lesson'));
  key('Escape');

  // ---- Profile, demo level-up ----
  click($('#openProfile'));
  check('profile shows the email and that it is not confirmed yet', text('#profileEmail').includes('not confirmed'));
  click($('#demoJump'));
  await until(() => $('#levelUp').classList.contains('show'));
  check('jumping to 45 days triggers LEVEL UP', $('#levelUp').classList.contains('show') && text('#levelUpText').includes('Trailblazer'));
  click($('#levelUpClose'));
  await until(() => text('#homeLevelName') === 'Trailblazer');
  check('home shows Level 1 Trailblazer after the level-up', text('#homeLevelName') === 'Trailblazer');
  check('the ladder unlocks level 1', $$('#ladder .rung.locked').length === 4);

  // ---- New: Gym tab, food log, achievements and sharing ----
  check('the bottom bar has six tabs, including Gym', $$('.tabbar [data-go]').length === 6 && $('.tabbar [data-go="gym"]') !== null);
  click($('.tabbar [data-go="gym"]'));
  check('Gym tab opens with a find-gyms button', $('.screen.active').dataset.screen === 'gym' && $('#findGyms') !== null);
  click($('#findGyms'));
  await until(() => $('#toast').textContent.includes('Location'));
  check('finding gyms without location access explains what to do', $('#toast').textContent.includes('Location'), $('#toast').textContent);

  click($('.tabbar [data-go="refuel"]'));
  await until(() => !$('#consentBox').hidden || !$('#nutritionBox').hidden);
  check('the food log asks for consent first', !$('#consentBox').hidden && $('#nutritionBox').hidden);
  $('#consentCheck').checked = true;
  click($('#consentOn'));
  await until(() => !$('#nutritionBox').hidden);
  check('turning on the food log shows the meal form', !$('#nutritionBox').hidden);
  click($('#mealChoices [data-meal="lunch"]'));
  type($('#foodSelect'), 'dal');
  click($('#addMeal'));
  await until(() => $('#todayMeals').textContent.includes('Dal'));
  check('a meal is added to today\'s log', $('#todayMeals').textContent.includes('Dal'));
  check('calorie totals are hidden by default', $('#totalLine').textContent.includes('hidden'));

  click($('#openProfile'));
  click($('[data-setting="showCalories"]'));
  await until(() => $('[data-setting="showCalories"]').getAttribute('aria-checked') === 'true');
  check('the calorie setting turns totals on', $('[data-setting="showCalories"]').getAttribute('aria-checked') === 'true');
  click($('#profileSheet [data-close]'));
  await until(() => $('#totalLine').textContent.includes('kcal'));
  check('totals appear once the setting is on', $('#totalLine').textContent.includes('kcal'), $('#totalLine').textContent);

  click($('#detailSave'));
  check('saving details asks for consent first', $('#detailError').textContent.includes('agree'));

  // Stores near a food card: without location, the user is told why.
  click($('[data-store]'));
  await until(() => $('#toast').textContent.includes('Location'), 2500);
  check('the stores search explains that location is off', $('#toast').textContent.includes('Location'), $('#toast').textContent);

  click($('.tabbar [data-go="hero"]'));
  await until(() => $('#achievementList').textContent.length > 0);
  check('the Hero tab lists earned achievements', $('#achievementList').textContent.includes('First'));
  click($('[data-share-ach]'));
  check('Share opens the share sheet with the achievement caption', $('#shareSheet').classList.contains('show') && $('#shareCaption').textContent.length > 10);
  key('Escape');
  check('the share sheet closes', !$('#shareSheet').classList.contains('show'));

  // ---- Log out ----
  click($('#openProfile'));
  click($('#logoutBtn'));
  await until(() => $('#authSheet').classList.contains('show'));
  check('logging out shows the sign-in sheet again', $('#authSheet').classList.contains('show'));

  // ---- Forgot password (the same answer for any email) ----
  click($('#forgotLink'));
  check('forgot password shows only the email field', $('#authPassword').closest('label').hidden === true && $('#authTitle').textContent === 'Reset your password');
  type($('#authEmail'), email);
  submit($('#authForm'));
  await until(() => $('#authError').textContent.length > 0);
  check('forgot password confirms without revealing the account', $('#authError').textContent.includes("If an account exists"), $('#authError').textContent);
  click($('#backToLogin'));

  // ---- Log back in: progress persists on the server ----
  check('switching to Log in hides the name field', $('#authNameField').hidden === true && $('#authTitle').textContent === 'Welcome back');
  type($('#authEmail'), email);
  type($('#authPassword'), 'wrong-password');
  submit($('#authForm'));
  await until(() => $('#authError').textContent.length > 0);
  check('a wrong password shows a clear error', $('#authError').textContent.includes('incorrect'), $('#authError').textContent);
  type($('#authPassword'), 'pass-word-123');
  submit($('#authForm'));
  await until(() => !$('#authSheet').classList.contains('show'));
  check('logging back in restores the account', !$('#authSheet').classList.contains('show') && text('#homeGreeting').includes('Maya'));
  check('level 1 survives log-out and log-in', text('#homeLevelName') === 'Trailblazer', text('#homeLevelName'));
  check('the 45-day streak survives log-out and log-in', text('#topStreakNum') === '45', text('#topStreakNum'));
  check('the friend is still in the Circle after logging in again', (click($('.tabbar [data-go="circle"]')), $('#friendList').textContent.includes('Ben')));
  await wait(300); // let the friends' feed finish loading before the window closes
  p.dom.window.close();

  // ---- The emailed reset link opens the choose-a-password page ----
  const resetShim = makeShim(base);
  const resetEmail = 'reset' + stamp + '@example.com';
  await resetShim('/api/auth/signup', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: 'Rae', email: resetEmail, password: 'old-password-1', timezone: 'UTC' }) });
  await resetShim('/api/auth/forgot', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: resetEmail }) });
  const token = tokenFrom(latestEmail(srv.dataDir, resetEmail, 'Reset'), 'reset');
  check('a reset email with a link was sent', Boolean(token));

  const r = bootPage(base, '/?reset=' + encodeURIComponent(token));
  await until(() => r.$('#skipIntro'));
  r.click(r.$('#skipIntro'));
  await until(() => r.$('#resetSheet').classList.contains('show'));
  check('the emailed link opens the choose-a-password page', r.$('#resetSheet').classList.contains('show'));
  check('the address bar is cleaned after opening the link', r.w.location.search === '');
  r.type(r.$('#resetPassword'), 'new-password-2');
  r.submit(r.$('#resetForm'));
  await until(() => r.$('#authError').classList.contains('auth-ok'));
  check('saving a new password confirms and asks to log in', r.$('#authError').classList.contains('auth-ok') && r.$('#authError').textContent.includes('updated'), r.$('#authError').textContent);
  r.type(r.$('#authEmail'), resetEmail);
  r.type(r.$('#authPassword'), 'new-password-2');
  r.submit(r.$('#authForm'));
  await until(() => !r.$('#authSheet').classList.contains('show'));
  check('the new password logs the user in', !r.$('#authSheet').classList.contains('show') && r.text('#homeGreeting').includes('Rae'));
  r.dom.window.close();

  console.log(failed ? `\n${passed} passed, ${failed} failed` : `\n${passed} passed, 0 failed`);
  await srv.stop();
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error('CRASH', e); process.exit(2); });
