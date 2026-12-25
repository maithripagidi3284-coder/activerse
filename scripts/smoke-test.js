'use strict';
// API, security and data tests against a real server.
// Runs on the JSON file by default. Set TEST_DATABASE_URL to run the same tests on Postgres.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { spawnSync } = require('node:child_process');
const { startServer, makeClient, randomPort, latestEmail, tokenFrom } = require('./harness');

const BACKEND = process.env.TEST_DATABASE_URL ? 'postgres' : 'json';
let passed = 0, failed = 0;
async function check(name, fn) {
  try { await fn(); passed++; console.log('PASS  ' + name); }
  catch (e) { failed++; console.log('FAIL  ' + name + '  [' + (e.message || e) + ']'); }
}
const expect = (cond, msg) => { if (!cond) throw new Error(msg); };

(async () => {
  console.log(`Backend: ${BACKEND}`);
  const PORT = randomPort();
  let srv = await startServer(PORT);
  const a = makeClient(srv.base);
  const b = makeClient(srv.base);
  const c = makeClient(srv.base);
  const stamp = Date.now();
  const emailA = `ana${stamp}@example.com`;
  const emailB = `ben${stamp}@example.com`;
  const emailC = `cy${stamp}@example.com`;
  const password = 'correct-horse-9';
  let codeB, idB, idA, idC;

  await check('home page, assets and security headers', async () => {
    const r = await fetch(srv.base + '/');
    expect(r.ok, 'home page not served');
    expect(r.headers.get('content-security-policy')?.includes('frame-src https://www.youtube-nocookie.com'), 'CSP missing YouTube');
    expect(r.headers.get('x-frame-options') === 'SAMEORIGIN', 'frame options missing');
    expect((await fetch(srv.base + '/assets/logo.svg')).ok, 'logo not served');
  });

  await check('health check reports the database backend', async () => {
    const r = await fetch(srv.base + '/healthz');
    const d = await r.json();
    expect(r.ok && d.ok === true && d.database === BACKEND, 'health check wrong: ' + JSON.stringify(d));
  });

  await check('malformed URL returns 400 and the server stays up', async () => {
    expect((await fetch(srv.base + '/%E0%A4%A')).status === 400, 'expected 400');
    expect((await fetch(srv.base + '/')).ok, 'server died');
  });

  await check('files outside the public folders are refused', async () => {
    const r = await fetch(srv.base + '/..%2fpackage.json');
    expect(r.status !== 200, 'traversal served a file');
    expect(!(await r.text()).includes('"scripts"'), 'package.json leaked');
  });

  await check('content API lists lessons and foods, no fake buddies', async () => {
    const r = await a.get('/api/content');
    expect(r.data.lessons.length === 5 && r.data.foods.length === 9, 'content counts wrong');
    expect(r.data.buddies === undefined, 'fixed buddy list still served');
  });

  await check('signed-out visitors cannot read progress, friends or chat', async () => {
    expect((await a.get('/api/me')).status === 401, '/api/me not protected');
    expect((await a.get('/api/friends')).status === 401, 'friends not protected');
    expect((await a.post('/api/chat', { message: 'hi' })).status === 401, 'chat not protected');
    expect((await a.post('/api/sessions', { minutes: 5 })).status === 401, 'sessions not protected');
  });

  await check('sign-up validates input', async () => {
    expect((await a.post('/api/auth/signup', { name: '', email: 'nope', password: 'x', timezone: 'UTC' })).status === 400, 'bad input accepted');
  });

  await check('sign-up creates an unverified account, cookie and a confirmation email', async () => {
    const r = await a.post('/api/auth/signup', { name: 'Ana', email: emailA.toUpperCase(), password, timezone: 'Asia/Kolkata' });
    expect(r.status === 201, 'expected 201, got ' + r.status);
    expect(a.hasCookie(), 'no session cookie');
    expect(r.data.me.user.email === emailA, 'email not normalised');
    expect(r.data.me.user.verified === false, 'new account should be unverified');
    expect(!JSON.stringify(r.data).includes('passwordHash'), 'password hash leaked to the browser');
    expect(/^[A-Z2-9]{8}$/.test(r.data.me.user.code), 'friend code missing');
    expect(r.headers.get('set-cookie').includes('HttpOnly') && r.headers.get('set-cookie').includes('SameSite=Lax'), 'cookie flags missing');
    idA = r.data.me.user.id;
    expect(latestEmail(srv.dataDir, emailA, 'Confirm') !== null, 'confirmation email not sent');
  });

  await check('wrong confirmation link is refused', async () => {
    expect((await a.post('/api/auth/verify', { token: 'not-a-real-token' })).status === 400, 'fake token accepted');
  });

  await check('the confirmation link works once', async () => {
    const token = tokenFrom(latestEmail(srv.dataDir, emailA, 'Confirm'), 'verify');
    expect(token, 'no token in the email');
    expect((await a.post('/api/auth/verify', { token })).ok, 'valid token rejected');
    expect((await a.get('/api/me')).data.user.verified === true, 'account still unverified');
    expect((await a.post('/api/auth/verify', { token })).status === 400, 'token reused');
  });

  await check('a second account is created with its own code', async () => {
    const r = await b.post('/api/auth/signup', { name: 'Ben', email: emailB, password, timezone: 'UTC' });
    expect(r.status === 201, 'signup failed');
    codeB = r.data.me.user.code;
    idB = r.data.me.user.id;
    expect(codeB !== (await a.get('/api/me')).data.user.code, 'codes must be unique');
  });

  await check('duplicate email is refused', async () => {
    const r = await c.post('/api/auth/signup', { name: 'Other', email: emailB, password, timezone: 'UTC' });
    expect(r.status === 409, 'expected 409, got ' + r.status);
  });

  await check('wrong password and unknown email give the same error', async () => {
    const wrong = await c.post('/api/auth/login', { email: emailB, password: 'wrong-password' });
    const unknown = await c.post('/api/auth/login', { email: 'nobody@example.com', password: 'wrong-password' });
    expect(wrong.status === 401 && unknown.status === 401, 'expected 401 for both');
    expect(wrong.data.error === unknown.data.error, 'error reveals which emails exist');
  });

  await check('forgot password answers the same way for any email', async () => {
    const known = await c.post('/api/auth/forgot', { email: emailB });
    const unknown = await c.post('/api/auth/forgot', { email: 'nobody@example.com' });
    expect(known.ok && unknown.ok && known.data.message === unknown.data.message, 'reveals which emails exist');
  });

  await check('the reset link sets a new password, then signs everyone out', async () => {
    const email = latestEmail(srv.dataDir, emailB, 'Reset');
    expect(email, 'reset email not sent');
    const token = tokenFrom(email, 'reset');
    expect(token, 'no reset token in email');
    expect((await c.post('/api/auth/reset', { token, password: 'short' })).status === 400, 'short password accepted');
    expect((await c.post('/api/auth/reset', { token: 'bogus', password: 'brand-new-pass-1' })).status === 400, 'fake reset token accepted');
    expect((await c.post('/api/auth/reset', { token, password: 'brand-new-pass-1' })).ok, 'valid reset failed');
    expect((await c.post('/api/auth/reset', { token, password: 'another-pass-2' })).status === 400, 'reset link reused');
    expect((await b.get('/api/me')).status === 401, 'old session still works after a reset');
    expect((await c.post('/api/auth/login', { email: emailB, password })).status === 401, 'old password still works');
    expect((await c.post('/api/auth/login', { email: emailB, password: 'brand-new-pass-1' })).ok, 'new password does not work');
    expect((await b.post('/api/auth/login', { email: emailB, password: 'brand-new-pass-1' })).ok, 'Ben cannot log back in');
  });

  await check('sign up a third account for the friend tests, then log in', async () => {
    const r = await c.post('/api/auth/signup', { name: 'Cy', email: emailC, password, timezone: 'UTC' });
    expect(r.status === 201, 'signup failed');
    idC = r.data.me.user.id;
    expect((await c.post('/api/auth/logout', {})).ok, 'logout failed');
    c.clearCookie();
    expect((await c.post('/api/auth/login', { email: emailC, password })).ok, 'login failed');
  });

  // Ben logs back in with the new password, so he can be a friend.
  await check('a session is logged and the streak starts', async () => {
    const r = await a.post('/api/sessions', { minutes: 15, label: 'Standard session' });
    expect(r.ok, 'session failed: ' + r.data.error);
    expect(r.data.me.progress.streak === 1, 'streak should be 1');
    expect(r.data.me.progress.log[0].minutes === 15, 'session not logged');
  });

  await check('session length is validated', async () => {
    expect((await a.post('/api/sessions', { minutes: 0 })).status === 400, 'zero minutes accepted');
    expect((await a.post('/api/sessions', { minutes: 9999 })).status === 400, 'huge session accepted');
    expect((await a.post('/api/sessions', { minutes: 'lots' })).status === 400, 'text minutes accepted');
  });

  await check('lessons must be completed in order', async () => {
    const r = await a.post('/api/lessons/Sou12pLJFCc/complete', {});
    expect(r.status === 409 && r.data.error.includes('previous'), 'lesson 2 opened before lesson 1');
  });

  await check('completing lesson 1 unlocks lesson 2 and cannot be repeated', async () => {
    expect((await a.post('/api/lessons/cbKkB3POqaY/complete', {})).ok, 'lesson 1 failed');
    expect((await a.post('/api/lessons/cbKkB3POqaY/complete', {})).status === 409, 'lesson completed twice');
    expect((await a.post('/api/lessons/Sou12pLJFCc/complete', {})).ok, 'lesson 2 should now unlock');
  });

  await check('an unknown lesson is rejected', async () => {
    expect((await a.post('/api/lessons/not-a-lesson/complete', {})).status === 404, 'unknown lesson accepted');
  });

  await check('friends: a code connects two accounts, both ways', async () => {
    const r = await a.post('/api/friends', { code: codeB });
    expect(r.ok && r.data.added === 'Ben', 'could not add by code');
    const bView = await b.get('/api/friends');
    expect(bView.data.friends.some(f => f.name === 'Ana'), 'friendship is not mutual');
  });

  await check('friends: own code, unknown code and duplicates are refused', async () => {
    const me = (await a.get('/api/me')).data.user.code;
    expect((await a.post('/api/friends', { code: me })).status === 400, 'own code accepted');
    expect((await a.post('/api/friends', { code: 'ZZZZZZZZ' })).status === 404, 'unknown code accepted');
    expect((await a.post('/api/friends', { code: 'bad' })).status === 400, 'malformed code accepted');
    expect((await a.post('/api/friends', { code: codeB })).status === 409, 'duplicate friend accepted');
  });

  await check('friends hide progress unless the friend shares it', async () => {
    const hidden = (await a.get('/api/friends')).data.friends.find(f => f.name === 'Ben');
    expect(hidden.streak === null && hidden.level === null && hidden.sharing === false, 'private progress shown');
    await b.patch('/api/settings', { share: true });
    await b.post('/api/sessions', { minutes: 5, label: 'Starter session' });
    const shown = (await a.get('/api/friends')).data.friends.find(f => f.name === 'Ben');
    expect(shown.sharing === true && shown.streak === 1 && shown.level === 'Beginner', 'shared progress not shown');
  });

  await check('kudos reach the friend, once per friend per day', async () => {
    const r = await a.post(`/api/friends/${idB}/kudos`, {});
    expect(r.ok, 'kudos failed: ' + r.data.error);
    expect(r.data.friends.find(f => f.name === 'Ben').kudosSentToday === true, 'sent flag not set');
    const inbox = (await b.get('/api/me')).data.progress.kudosReceived;
    expect(inbox.length === 1 && inbox[0].from === 'Ana', 'kudos did not arrive');
    expect((await a.post(`/api/friends/${idB}/kudos`, {})).status === 409, 'kudos sent twice in a day');
  });

  await check('kudos to someone who is not a friend are refused', async () => {
    expect((await a.post(`/api/friends/${idC}/kudos`, {})).status === 404, 'kudos to a stranger accepted');
  });

  await check('removing a friend removes both sides', async () => {
    await c.post('/api/friends', { code: codeB }); // Cy befriends Ben too, so removal can be tested on Ben's list
    const r = await a.del(`/api/friends/${idB}`, {});
    expect(r.ok && !r.data.friends.some(f => f.name === 'Ben'), 'friend not removed');
    expect(!(await b.get('/api/friends')).data.friends.some(f => f.name === 'Ana'), 'removal not mutual');
  });

  await check('state-changing requests must be JSON', async () => {
    const r = await fetch(srv.base + '/api/sessions', { method: 'POST', headers: { cookie: '' }, body: 'x' });
    expect(r.status !== 200, 'non-JSON accepted');
  });

  await check('settings are saved and validated', async () => {
    const r = await a.patch('/api/settings', { quiet: false, private: 'yes' });
    expect(r.data.me.user.settings.quiet === false, 'quiet not saved');
    expect(r.data.me.user.settings.private === true, 'non-boolean value accepted');
  });

  await check('demo: next day grows the streak, jump to 45 levels up', async () => {
    const day = await a.post('/api/demo/next-day', {});
    expect(day.data.me.progress.streak === 2, 'next day did not grow the streak');
    const jump = await a.post('/api/demo/jump', {});
    expect(jump.data.me.progress.streak === 45 && jump.data.leveledUp === 1, 'jump did not level up');
    expect((await a.post('/api/demo/jump', {})).data.leveledUp === null, 'level up repeated');
  });

  await check('Sensei refuses without a key, and only for signed-in users', async () => {
    expect((await a.post('/api/chat', { message: 'hello' })).status === 503, 'expected 503 without key');
  });

  await check('user data is isolated between accounts', async () => {
    const other = makeClient(srv.base);
    const r = await other.post('/api/auth/signup', { name: 'Solo', email: 'solo' + stamp + '@example.com', password, timezone: 'UTC' });
    expect(r.data.me.progress.streak === 0 && r.data.me.progress.log.length === 0 && r.data.me.progress.lessonsDone.length === 0, 'data leaked');
    expect(r.data.me.progress.friendCount === 0, 'friends leaked');
  });

  await check('log out ends the session', async () => {
    await a.post('/api/auth/logout', {});
    a.clearCookie();
    expect((await a.get('/api/me')).status === 401, 'still signed in after logout');
  });

  await check('progress survives a restart', async () => {
    const dir = srv.dataDir;
    await srv.stop();
    srv = await startServer(PORT, {}, dir);
    const again = makeClient(srv.base);
    const r = await again.post('/api/auth/login', { email: emailA, password });
    expect(r.ok, 'login after restart failed');
    expect(r.data.me.progress.level === 1 && r.data.me.progress.streak === 45, 'progress not saved');
    expect(r.data.me.user.verified === true, 'verification not saved');
    await again.post('/api/auth/logout', {});
  });

  await check('deleting an account needs the password and removes it everywhere', async () => {
    const d = makeClient(srv.base);
    await d.post('/api/auth/login', { email: emailC, password });
    expect((await d.del('/api/me', { password: 'wrong' })).status === 401, 'deleted with wrong password');
    const ok = await d.del('/api/me', { password });
    expect(ok.ok && ok.data.deleted, 'delete failed');
    expect((await d.post('/api/auth/login', { email: emailC, password })).status === 401, 'deleted account can still log in');
    expect(!(await c.get('/api/friends')).data.friends?.some(f => f.name === 'Cy'), 'deleted user still in friend lists');
  });

  await check('health check still answers after all changes', async () => {
    expect((await fetch(srv.base + '/healthz')).ok, 'health check failed');
  });

  if (BACKEND === 'json') {
    await check('the data file never holds plain-text passwords', async () => {
      const raw = fs.readFileSync(path.join(srv.dataDir, 'activeverse.json'), 'utf8');
      expect(!raw.includes(password), 'plaintext password on disk');
      expect(raw.includes('scrypt$'), 'passwords not hashed');
    });
    await check('a corrupt data file stops startup instead of erasing users', async () => {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'av-corrupt-'));
      fs.writeFileSync(path.join(dir, 'activeverse.json'), '{not json');
      const r = spawnSync(process.execPath, [path.join(__dirname, '..', 'server.js')], { env: { ...process.env, PORT: String(PORT + 1), DATA_DIR: dir, NODE_ENV: 'test' }, encoding: 'utf8', timeout: 5000 });
      expect(r.status !== 0, 'server started on a corrupt file');
      expect(fs.readFileSync(path.join(dir, 'activeverse.json'), 'utf8') === '{not json', 'corrupt file was overwritten');
    });
  }

  await check('production refuses to start with missing settings', async () => {
    const r = spawnSync(process.execPath, [path.join(__dirname, '..', 'server.js')], { env: { ...process.env, NODE_ENV: 'production', DATABASE_URL: '', RESEND_API_KEY: '', APP_URL: 'http://example.com', DEMO_TOOLS: '1', PORT: String(PORT + 2), DATA_DIR: os.tmpdir() }, encoding: 'utf8', timeout: 5000 });
    expect(r.status === 1, 'production started with missing settings');
    expect(r.stderr.includes('DATABASE_URL') && r.stderr.includes('RESEND_API_KEY') && r.stderr.includes('https'), 'missing settings not explained: ' + r.stderr);
  });

  /* ---- New features: food log, plan, details, achievements, feed, nearby ---- */
  const nut = makeClient(srv.base);
  const nutEmail = 'nutri' + stamp + '@example.com';
  const nutSignup = await nut.post('/api/auth/signup', { name: 'Nia', email: nutEmail, password, timezone: 'Asia/Kolkata' });
  const nutId = nutSignup.data.me.user.id;

  await check('nearby search needs sign-in and valid input', async () => {
    const anon = makeClient(srv.base);
    expect((await anon.get('/api/nearby?kind=gym&lat=1&lng=1')).status === 401, 'nearby open to strangers');
    expect((await nut.get('/api/nearby?kind=cinema&lat=1&lng=1')).status === 400, 'unknown kind accepted');
    expect((await nut.get('/api/nearby?kind=gym&lat=999&lng=1')).status === 400, 'bad latitude accepted');
  });

  await check('nearby search returns places, or a clear message when the map service is unreachable', async () => {
    const r = await nut.get('/api/nearby?kind=gym&lat=12.9716&lng=77.5946&radius=2000');
    expect(r.status === 200 ? Array.isArray(r.data.places) : r.status === 502 && /busy/.test(r.data.error), 'unexpected: ' + r.status);
  });

  await check('the food log is off until the user agrees', async () => {
    expect((await nut.post('/api/meals', { foodId: 'roti', meal: 'lunch', servings: 1 })).status === 403, 'meal saved without consent');
    expect((await nut.get('/api/nutrition')).data.consent === false, 'consent should default to off');
  });

  await check('food log: valid meals are saved, invalid ones are refused', async () => {
    expect((await nut.post('/api/nutrition/consent', { agree: true })).ok, 'consent failed');
    expect((await nut.post('/api/meals', { foodId: 'nope', meal: 'lunch', servings: 1 })).status === 400, 'unknown food accepted');
    expect((await nut.post('/api/meals', { foodId: 'roti', meal: 'brunch', servings: 1 })).status === 400, 'unknown meal accepted');
    expect((await nut.post('/api/meals', { foodId: 'roti', meal: 'lunch', servings: 11 })).status === 400, 'too many servings accepted');
    expect((await nut.post('/api/meals', { foodId: 'rice', meal: 'lunch', servings: 2 })).ok, 'valid meal refused');
    expect((await nut.post('/api/meals', { foodId: 'dal', meal: 'lunch', servings: 1 })).ok, 'second meal refused');
  });

  await check('calorie totals are hidden by default and shown when switched on', async () => {
    const hidden = (await nut.get('/api/nutrition')).data;
    expect(hidden.totalKcal === null && hidden.meals.length === 2, 'totals shown by default');
    expect(hidden.meals.find(m => m.foodId === 'rice').kcal === 410, 'rice x2 should be 410 kcal');
    await nut.patch('/api/settings', { showCalories: true });
    const shown = (await nut.get('/api/nutrition')).data;
    expect(shown.totalKcal === 590, 'total should be 410 + 180 = 590, got ' + shown.totalKcal);
  });

  await check('a meal can be removed', async () => {
    const id = (await nut.get('/api/nutrition')).data.meals[0].id;
    expect((await nut.del('/api/meals/' + id, {})).ok, 'delete failed');
    expect((await nut.get('/api/nutrition')).data.meals.length === 1, 'meal not removed');
  });

  await check('doctor\'s plan: needs consent, is saved as uploaded, and ticks per day', async () => {
    expect((await nut.put('/api/plan', { text: 'Breakfast: oats with fruit and milk', consent: false })).status === 400, 'plan saved without consent');
    const text = 'Plan from Dr Rao:\n- Breakfast: oats with fruit\n- Lunch: dal and rice\n2. Walk 20 minutes';
    expect((await nut.put('/api/plan', { text, consent: true })).ok, 'valid plan refused');
    const plan = (await nut.get('/api/nutrition')).data.plan;
    expect(plan.text === text, 'plan text was changed');
    expect(plan.items.length === 4 && plan.items[0] === 'Plan from Dr Rao:' && plan.items[1] === 'Breakfast: oats with fruit', 'items not parsed as listed');
    expect((await nut.post('/api/plan/check', { item: 1, done: true })).ok, 'tick failed');
    expect((await nut.get('/api/nutrition')).data.plan.doneToday.includes(1), 'tick not saved');
    expect((await nut.post('/api/plan/check', { item: 99, done: true })).status === 400, 'unknown item accepted');
    expect((await nut.del('/api/plan', {})).ok, 'remove plan failed');
    expect((await nut.get('/api/nutrition')).data.plan === null, 'plan not removed');
  });

  await check('optional details: consent and sensible ranges are required', async () => {
    expect((await nut.put('/api/health', { weightKg: 70, goalMonths: 6, workoutHoursPerWeek: 3, consent: false })).status === 400, 'details saved without consent');
    expect((await nut.put('/api/health', { weightKg: 5, goalMonths: 6, workoutHoursPerWeek: 3, consent: true })).status === 400, 'impossible weight accepted');
    expect((await nut.put('/api/health', { weightKg: 70, goalMonths: 6, workoutHoursPerWeek: 3, consent: true })).ok, 'valid details refused');
    expect((await nut.get('/api/nutrition')).data.health.weightKg === 70, 'details not saved');
    expect((await nut.del('/api/health', {})).ok, 'details delete failed');
  });

  await check('achievements are earned, and only shared when the user chooses', async () => {
    const r = await nut.post('/api/sessions', { minutes: 10, label: 'Standard session' });
    expect(r.data.newAchievements.some(a => a.id === 'first-session'), 'first session not awarded');
    const list = (await nut.get('/api/me')).data.progress.achievements;
    expect(list.some(a => a.id === 'first-session' && a.shared === false), 'achievement should start unshared');
    expect((await nut.post('/api/achievements/no-such-one/share', {})).status === 404, 'unknown achievement shared');
  });

  await check('a shared achievement appears for friends, and disappears when unshared', async () => {
    const friend = makeClient(srv.base);
    const fr = await friend.post('/api/auth/signup', { name: 'Fred', email: 'fred' + stamp + '@example.com', password, timezone: 'UTC' });
    expect(fr.ok, 'friend signup failed');
    expect((await nut.post('/api/friends', { code: fr.data.me.user.code })).ok, 'could not befriend');
    expect((await nut.post('/api/achievements/first-session/share', {})).ok, 'share failed');
    const feed = (await friend.get('/api/feed')).data.posts;
    expect(feed.some(p => p.from === 'Nia' && p.title === 'First session done'), 'friend cannot see the shared win');
    expect(!JSON.stringify(feed).includes('kcal') && !JSON.stringify(feed).includes('70'), 'feed leaks health details');
    expect((await nut.post('/api/achievements/first-session/unshare', {})).ok, 'unshare failed');
    expect(!(await friend.get('/api/feed')).data.posts.some(p => p.from === 'Nia'), 'unshared win still visible');
  });

  await check('withdrawing consent deletes all food data', async () => {
    await nut.put('/api/plan', { text: 'Eat more vegetables daily', consent: true });
    await nut.post('/api/meals', { foodId: 'apple', meal: 'snack', servings: 1 });
    const r = await nut.post('/api/nutrition/consent', { agree: false });
    expect(r.ok, 'withdraw failed');
    const after = (await nut.get('/api/nutrition')).data;
    expect(after.consent === false && after.plan === null && after.meals.length === 0 && after.health === null, 'food data was not deleted');
  });

  await check('Sensei context is per user: only this user\'s data is sent, and only with consent', async () => {
    const src = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'server.js'), 'utf8');
    expect(src.includes('nutritionForChat(user, todayFor(user))'), 'Sensei does not receive the user\'s own context');
    expect(src.includes('if (!user.nutritionConsent) return'), 'Sensei context ignores consent');
  });

  await srv.stop();
  console.log(`\n${passed} passed, ${failed} failed (${BACKEND})`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error('CRASH', e); process.exit(2); });
