'use strict';

/**
 * Activeverse server.
 * - Serves the app (index.html and assets).
 * - Accounts: sign up, email verification, log in/out, password reset, account deletion.
 * - Progress on the server: streaks, levels, lessons, friends, kudos, settings.
 * - Data: Postgres when DATABASE_URL is set (production); a JSON file otherwise (local).
 * - Email: Resend when RESEND_API_KEY is set.
 * - Sensei (optional): the Groq or xAI key stays on the server.
 */

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { URL } = require('node:url');

const progress = require('./lib/progress');
const auth = require('./lib/auth');
const { LESSONS, FOODS } = require('./lib/content');
const { createDb } = require('./lib/db');
const { createMailer } = require('./lib/mailer');
const { CALORIE_FOODS, MEALS, findFood } = require('./lib/food');
const { grantNew } = require('./lib/achievements');
const { findNearby } = require('./lib/nearby');

const ROOT = __dirname;
loadEnvFile();

const PORT = Number(process.env.PORT || 4173);
const HOST = process.env.HOST || '127.0.0.1';
const APP_URL = (process.env.APP_URL || `http://127.0.0.1:${PORT}`).replace(/\/$/, '');
const PRODUCTION = process.env.NODE_ENV === 'production';
const DATABASE_URL = process.env.DATABASE_URL || '';
const DATA_DIR = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(ROOT, 'data');
const DEMO_TOOLS = process.env.DEMO_TOOLS !== '0';
const COOKIE_SECURE = APP_URL.startsWith('https://') || process.env.COOKIE_SECURE === '1';
const TRUST_PROXY = process.env.TRUST_PROXY === '1';
const RESEND_API_KEY = process.env.RESEND_API_KEY || '';
const MAIL_FROM = process.env.MAIL_FROM || 'Activeverse <onboarding@resend.dev>';
const XAI_API_KEY = process.env.XAI_API_KEY || '';
const XAI_MODEL = process.env.XAI_MODEL || 'grok-4.7';
const BODY_LIMIT = 24 * 1024;
const MAX_MESSAGE = 600;
const MAX_FRIENDS = 100;

// Refuse unsafe production settings instead of starting with them.
if (PRODUCTION) {
  const missing = [];
  if (!DATABASE_URL) missing.push('DATABASE_URL (the JSON file would be lost on most hosts)');
  if (!RESEND_API_KEY) missing.push('RESEND_API_KEY (verification and reset emails must be sent)');
  if (!APP_URL.startsWith('https://')) missing.push('APP_URL starting with https:// (session cookies need HTTPS)');
  if (DEMO_TOOLS) missing.push('DEMO_TOOLS=0 (demo controls must be off for real users)');
  if (missing.length) {
    console.error('Refusing to start in production. Set:\n - ' + missing.join('\n - '));
    process.exit(1);
  }
}

const mailer = createMailer({
  apiKey: RESEND_API_KEY, from: MAIL_FROM,
  log: !PRODUCTION && process.env.NODE_ENV !== 'test',
  outboxFile: process.env.NODE_ENV === 'test' ? path.join(DATA_DIR, 'outbox.jsonl') : ''
});
let db = null;

/* ---------- Helpers ---------- */

function loadEnvFile() {
  const envPath = path.join(ROOT, '.env');
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const i = trimmed.indexOf('=');
    if (i < 1) continue;
    const key = trimmed.slice(0, i).trim();
    let value = trimmed.slice(i + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1);
    if (!process.env[key]) process.env[key] = value;
  }
}

function httpError(status, message) {
  return Object.assign(new Error(message), { status });
}

function send(res, status, payload, headers = {}) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    ...headers
  });
  res.end(body);
}

function makeLimiter(max, windowMs) {
  const buckets = new Map();
  return (key) => {
    const now = Date.now();
    const b = buckets.get(key) || { start: now, count: 0 };
    if (now - b.start >= windowMs) { b.start = now; b.count = 0; }
    b.count += 1;
    buckets.set(key, b);
    if (buckets.size > 5000) for (const [k, v] of buckets) if (now - v.start >= windowMs) buckets.delete(k);
    return b.count > max;
  };
}
const authLimited = makeLimiter(20, 15 * 60_000);
const emailLimited = makeLimiter(5, 60 * 60_000);
const chatLimited = makeLimiter(12, 60_000);
const nearbyLimited = makeLimiter(30, 60_000);

function clientIp(req) {
  if (TRUST_PROXY) {
    const forwarded = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
    if (forwarded) return forwarded;
  }
  return req.socket.remoteAddress || 'local';
}

async function readJson(req) {
  const type = String(req.headers['content-type'] || '').toLowerCase();
  if (!type.startsWith('application/json')) throw httpError(415, 'Send the request as JSON.');
  const chunks = [];
  let bytes = 0;
  for await (const chunk of req) {
    bytes += chunk.length;
    if (bytes > BODY_LIMIT) throw httpError(413, 'Request is too large.');
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
  } catch {
    throw httpError(400, 'Request body must be valid JSON.');
  }
}

async function currentSession(req) {
  const token = auth.parseCookies(req.headers.cookie)[auth.COOKIE];
  if (!token) return null;
  const hash = auth.hashSessionToken(token);
  const session = await db.getSession(hash);
  if (!session || session.expiresAt < Date.now()) return null;
  const user = await db.getUserById(session.userId);
  return user ? { user, hash } : null;
}

async function needUser(req) {
  const found = await currentSession(req);
  if (!found) throw httpError(401, 'Please log in to continue.');
  return found.user;
}

function todayFor(user) {
  return progress.addDays(auth.localDate(user.timezone), user.demoOffset || 0);
}

function publicUser(user) {
  return {
    id: user.id, name: user.name, email: user.email, code: user.code,
    timezone: user.timezone, settings: user.settings, verified: Boolean(user.emailVerifiedAt)
  };
}

function mePayload(user) {
  const p = user.progress;
  return {
    user: publicUser(user),
    progress: {
      streak: p.streak, level: p.level, lastActive: p.lastActive, shieldWeek: p.shieldWeek,
      lessonsDone: p.lessonsDone, log: p.log,
      achievements: p.achievements || [],
      kudosReceived: (p.kudosReceived || []).slice(0, 20),
      friendCount: (user.friends || []).length
    },
    today: todayFor(user),
    demoEnabled: DEMO_TOOLS
  };
}

// Apply a change to the signed-in user under a row lock, then return their state.
async function changeUser(req, change) {
  const { id } = await needUser(req);
  const result = await db.updateUser(id, async (user) => {
    const today = todayFor(user);
    progress.settleStreak(user.progress, today);
    const outcome = (await change(user, today)) || {};
    const newAchievements = grantNew(user.progress, achievementContext(user), new Date());
    return { outcome: { ...outcome, newAchievements }, me: mePayload(user) };
  });
  if (!result) throw httpError(404, 'Account not found.');
  return { ok: true, ...result.outcome, me: result.me };
}

function sendEmail(to, subject, text) {
  return mailer.send({ to, subject, text }).catch((error) => {
    console.error('Email failed:', error.message);
    return { delivered: false };
  });
}

async function issueEmailToken(userId, kind, lifetimeMs) {
  const { token, hash } = auth.newEmailToken();
  await db.insertToken(hash, userId, kind, Date.now() + lifetimeMs);
  return token;
}

async function sendVerification(user) {
  const token = await issueEmailToken(user.id, 'verify', 48 * 3600_000);
  const link = `${APP_URL}/?verify=${encodeURIComponent(token)}`;
  await sendEmail(user.email, 'Confirm your Activeverse email', `Hi ${user.name},\n\nWelcome to Activeverse! Confirm your email to keep your progress safe:\n${link}\n\nThis link works for 48 hours. If you did not sign up, you can ignore this email.`);
}

/* ---------- Sensei (optional AI proxy) ---------- */

const SENSEI_INSTRUCTIONS = [
  'You are Sensei, the kind, encouraging fitness companion inside Activeverse, a friendly fitness app for beginners.',
  'Use a warm, upbeat, respectful tone. Be practical, inclusive and never shame or compare people.',
  'Support sustainable movement, enjoyment, consistency, friendship and rest. Treat rest days as valid.',
  'Do not diagnose injuries or medical conditions, prescribe treatment, or claim to replace a qualified professional.',
  'Do not set calorie budgets, weight-loss targets, restrictive meal plans, or tell users they have earned or must burn off food.',
  'When discussing food, offer general, balanced ideas and remind users to consider allergies, preferences and qualified advice where relevant.',
  'Do not recommend dangerous challenges, extreme exercise, dehydration, overtraining or ignoring pain.',
  'If someone describes concerning symptoms or an injury, recommend stopping the activity and getting appropriate help from a trusted adult or qualified health professional.',
  'Keep replies concise and easy to understand. Ask at most one useful follow-up question when needed.'
].join(' ');

function cleanHistory(history, message) {
  const allowed = Array.isArray(history) ? history.slice(-8) : [];
  const cleaned = allowed
    .filter(item => item && (item.role === 'user' || item.role === 'assistant') && typeof item.content === 'string')
    .map(item => ({ role: item.role, content: item.content.slice(0, 1000) }));
  const last = cleaned[cleaned.length - 1];
  if (!last || last.role !== 'user' || last.content !== message) cleaned.push({ role: 'user', content: message });
  return cleaned;
}

function extractOutputText(data) {
  if (typeof data.output_text === 'string' && data.output_text.trim()) return data.output_text.trim();
  const parts = [];
  for (const item of Array.isArray(data.output) ? data.output : []) {
    for (const content of Array.isArray(item.content) ? item.content : []) {
      if ((content.type === 'output_text' || content.type === 'text') && typeof content.text === 'string') parts.push(content.text);
    }
  }
  return parts.join('\n').trim();
}

async function handleChat(req, res) {
  const user = await needUser(req);
  if (chatLimited(user.id)) return send(res, 429, { error: 'Too many messages in a short period. Please try again in a minute.' });
  const body = await readJson(req);
  if (!XAI_API_KEY) return send(res, 503, { error: 'Sensei is in demo mode. The live AI is not connected yet.' });
  const message = typeof body.message === 'string' ? body.message.trim().slice(0, MAX_MESSAGE) : '';
  if (!message) return send(res, 400, { error: 'Please enter a message.' });

  const p = user.progress;
  const instructions = `${SENSEI_INSTRUCTIONS}\n\nCurrent app context: character level ${progress.LEVEL_NAMES[p.level]}; ${p.streak}-day streak.\n${nutritionForChat(user, todayFor(user))}`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 45_000);
  try {
    const upstream = await fetch('https://api.x.ai/v1/responses', {
      method: 'POST',
      headers: { Authorization: `Bearer ${XAI_API_KEY}`, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ model: XAI_MODEL, instructions, input: cleanHistory(body.history, message), max_output_tokens: 550 }),
      signal: controller.signal
    });
    const data = await upstream.json().catch(() => ({}));
    if (!upstream.ok) {
      const detail = String(data.error?.message || data.message || `status ${upstream.status}`).slice(0, 240);
      return send(res, 502, { error: `Sensei could not answer right now: ${detail}` });
    }
    const reply = extractOutputText(data);
    if (!reply) return send(res, 502, { error: 'Sensei returned an empty response. Please try again.' });
    return send(res, 200, { reply, model: XAI_MODEL });
  } catch (error) {
    return send(res, 502, { error: error.name === 'AbortError' ? 'Sensei timed out. Please try again.' : 'Could not reach the AI service.' });
  } finally {
    clearTimeout(timeout);
  }
}

/* ---------- Friends ---------- */

async function friendView(friendId, viewer) {
  const f = await db.getUserById(friendId);
  if (!f) return null;
  const sharing = Boolean(f.settings && f.settings.share);
  const sentToday = viewer.progress.kudosSent[friendId] === todayFor(viewer);
  return {
    id: f.id,
    name: f.name,
    initial: (f.name || '?')[0].toUpperCase(),
    streak: sharing ? f.progress.streak : null,
    level: sharing ? progress.LEVEL_NAMES[f.progress.level] : null,
    sharing,
    kudosSentToday: sentToday
  };
}

async function friendList(user) {
  const out = [];
  for (const id of user.friends || []) {
    const view = await friendView(id, user);
    if (view) out.push(view);
  }
  return out;
}

/* ---------- API ---------- */

// Facts the achievement rules need. Only counts and levels, never health details.
function achievementContext(user) {
  return {
    sessions: user.progress.log.length,
    lessons: user.progress.lessonsDone.length,
    totalLessons: LESSONS.length,
    streak: user.progress.streak,
    level: user.progress.level
  };
}

function planItems(text) {
  return text.split(/\r?\n/)
    .map(line => line.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, '').trim())
    .filter(Boolean)
    .map(line => line.slice(0, 200))
    .slice(0, 30);
}

function nutritionView(user, today) {
  const meals = (user.meals || []).filter(m => m.date === today);
  const total = meals.reduce((sum, m) => sum + m.kcal, 0);
  const plan = user.plan ? {
    text: user.plan.text,
    items: user.plan.items,
    uploadedAt: user.plan.uploadedAt,
    doneToday: (user.planChecks || {})[today] || []
  } : null;
  return {
    ok: true,
    today,
    consent: Boolean(user.nutritionConsent),
    showCalories: Boolean(user.settings.showCalories),
    totalKcal: user.settings.showCalories ? total : null,
    meals,
    foods: CALORIE_FOODS,
    mealTypes: MEALS,
    plan,
    health: user.health || null
  };
}

// What Sensei may know about this user, from their own data only.
function nutritionForChat(user, today) {
  if (!user.nutritionConsent) return '';
  const meals = (user.meals || []).filter(m => m.date === today);
  const total = meals.reduce((sum, m) => sum + m.kcal, 0);
  const parts = [];
  if (meals.length) parts.push(`Today's food log: ${meals.map(m => `${m.meal}: ${m.name} x${m.servings}`).join('; ')} (about ${total} kcal in total).`);
  else parts.push("Today's food log is empty.");
  if (user.health) parts.push(`Details the user shared: weight ${user.health.weightKg} kg, goal in ${user.health.goalMonths} months, ${user.health.workoutHoursPerWeek} workout hours per week.`);
  if (user.plan) {
    const done = (user.planChecks || {})[today] || [];
    parts.push(`The user's doctor's plan (follow it as written, never change it, and say to check with their doctor for any change): """${user.plan.text.slice(0, 3000)}""" Items done today: ${done.length} of ${user.plan.items.length}.`);
  }
  return parts.join('\n');
}

const LESSON_ROUTE = /^\/api\/lessons\/([A-Za-z0-9_-]{1,20})\/complete$/;
const FRIEND_ROUTE = /^\/api\/friends\/([A-Za-z0-9-]{1,64})(\/kudos)?$/;

async function handleApi(req, res, pathname) {
  const method = req.method;
  const is = (p, m) => pathname === p && method === m;

  if (is('/healthz', 'GET')) {
    await db.ping();
    return send(res, 200, { ok: true, database: db.kind });
  }
  if (is('/api/status', 'GET')) {
    return send(res, 200, { configured: Boolean(XAI_API_KEY), demoEnabled: DEMO_TOOLS, emailConfigured: mailer.configured });
  }
  if (is('/api/content', 'GET')) {
    return send(res, 200, { levels: progress.LEVEL_NAMES, daysPerLevel: progress.DAYS_PER_LEVEL, lessons: LESSONS, foods: FOODS });
  }

  /* ---- Accounts ---- */

  if (is('/api/auth/signup', 'POST')) {
    if (authLimited(clientIp(req))) throw httpError(429, 'Too many attempts. Please wait a few minutes.');
    const input = auth.validSignup(await readJson(req));
    if (input.errors.length) return send(res, 400, { error: input.errors.join(' ') });
    const passwordHash = await auth.hashPassword(input.password);
    const id = crypto.randomUUID();
    const user = {
      id, name: input.name, email: input.email, passwordHash, timezone: input.timezone, demoOffset: 0,
      code: auth.newCode(), emailVerifiedAt: null, createdAt: new Date().toISOString(),
      settings: { private: true, quiet: true, share: false },
      friends: [],
      meals: [], plan: null, planChecks: {}, health: null, nutritionConsent: false,
      progress: progress.newProgress()
    };
    const created = await db.insertUser(user);
    if (!created) throw httpError(409, 'An account with this email already exists. Try logging in.');
    const token = auth.newSessionToken();
    await db.insertSession(auth.hashSessionToken(token), id, Date.now() + auth.SESSION_DAYS * 86400000);
    await sendVerification(user);
    return send(res, 201, { ok: true, me: mePayload(user) }, { 'Set-Cookie': auth.sessionCookie(token, { secure: COOKIE_SECURE }) });
  }

  if (is('/api/auth/login', 'POST')) {
    if (authLimited(clientIp(req))) throw httpError(429, 'Too many attempts. Please wait a few minutes.');
    const body = await readJson(req);
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const password = typeof body.password === 'string' ? body.password : '';
    const user = email ? await db.getUserByEmail(email) : null;
    // Hash even for unknown emails, so response time does not reveal which emails exist.
    const ok = await auth.verifyPassword(password, user ? user.passwordHash : await dummyHash());
    if (!user || !ok) throw httpError(401, 'Email or password is incorrect.');
    const token = auth.newSessionToken();
    await db.insertSession(auth.hashSessionToken(token), user.id, Date.now() + auth.SESSION_DAYS * 86400000);
    return send(res, 200, { ok: true, me: mePayload(user) }, { 'Set-Cookie': auth.sessionCookie(token, { secure: COOKIE_SECURE }) });
  }

  if (is('/api/auth/logout', 'POST')) {
    const found = await currentSession(req);
    if (found) await db.deleteSession(found.hash);
    return send(res, 200, { ok: true }, { 'Set-Cookie': auth.clearSessionCookie({ secure: COOKIE_SECURE }) });
  }

  if (is('/api/auth/verify', 'POST')) {
    const body = await readJson(req);
    const token = typeof body.token === 'string' ? body.token : '';
    const userId = token ? await db.takeToken(auth.hashSessionToken(token), 'verify') : null;
    if (!userId) throw httpError(400, 'This link has expired or was already used. Request a new one from the app.');
    await db.updateUser(userId, (user) => { user.emailVerifiedAt = new Date().toISOString(); });
    return send(res, 200, { ok: true });
  }

  if (is('/api/auth/resend-verify', 'POST')) {
    const user = await needUser(req);
    if (!user.emailVerifiedAt && !emailLimited(user.id)) await sendVerification(user);
    return send(res, 200, { ok: true, message: 'If your email is not confirmed yet, a new link is on its way.' });
  }

  if (is('/api/auth/forgot', 'POST')) {
    if (authLimited(clientIp(req))) throw httpError(429, 'Too many attempts. Please wait a few minutes.');
    const body = await readJson(req);
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const user = email ? await db.getUserByEmail(email) : null;
    if (user && !emailLimited(user.id)) {
      const token = await issueEmailToken(user.id, 'reset', 3600_000);
      await sendEmail(user.email, 'Reset your Activeverse password', `Hi ${user.name},\n\nUse this link to choose a new password (valid for 1 hour):\n${APP_URL}/?reset=${encodeURIComponent(token)}\n\nIf you did not ask for this, you can ignore this email. Your password has not changed.`);
    }
    // Same answer whether or not the account exists.
    return send(res, 200, { ok: true, message: "If an account exists for that email, we've sent a reset link." });
  }

  if (is('/api/auth/reset', 'POST')) {
    if (authLimited(clientIp(req))) throw httpError(429, 'Too many attempts. Please wait a few minutes.');
    const body = await readJson(req);
    const password = typeof body.password === 'string' ? body.password : '';
    if (password.length < 8 || password.length > 200) throw httpError(400, 'Your new password must be at least 8 characters.');
    const token = typeof body.token === 'string' ? body.token : '';
    const userId = token ? await db.takeToken(auth.hashSessionToken(token), 'reset') : null;
    if (!userId) throw httpError(400, 'This reset link has expired or was already used. Request a new one.');
    const passwordHash = await auth.hashPassword(password);
    await db.updateUser(userId, (user) => { user.passwordHash = passwordHash; });
    await db.deleteSessionsForUser(userId);
    return send(res, 200, { ok: true, message: 'Your password was updated. Please log in.' });
  }

  if (is('/api/me', 'GET')) {
    const found = await currentSession(req);
    if (!found) throw httpError(401, 'Please log in to continue.');
    const user = found.user;
    // Persist a streak reset caused by time passing.
    if (progress.settleStreak(user.progress, todayFor(user))) {
      await db.updateUser(user.id, (u) => progress.settleStreak(u.progress, todayFor(u)));
    }
    return send(res, 200, mePayload(user));
  }

  if (is('/api/me', 'DELETE')) {
    const user = await needUser(req);
    const body = await readJson(req);
    const ok = await auth.verifyPassword(typeof body.password === 'string' ? body.password : '', user.passwordHash);
    if (!ok) throw httpError(401, 'Password is incorrect. Your account was not deleted.');
    // Remove the user from their friends' lists before deleting the account.
    for (const friendId of user.friends || []) {
      await db.updateUser(friendId, (f) => { f.friends = (f.friends || []).filter(x => x !== user.id); });
    }
    await db.deleteUser(user.id);
    return send(res, 200, { ok: true, deleted: true }, { 'Set-Cookie': auth.clearSessionCookie({ secure: COOKIE_SECURE }) });
  }

  /* ---- Progress ---- */

  if (is('/api/settings', 'PATCH')) {
    const body = await readJson(req);
    return send(res, 200, await changeUser(req, (user) => {
      for (const key of ['private', 'quiet', 'share', 'showCalories']) if (typeof body[key] === 'boolean') user.settings[key] = body[key];
    }));
  }

  if (is('/api/sessions', 'POST')) {
    const body = await readJson(req);
    const minutes = Number(body.minutes);
    if (!Number.isInteger(minutes) || minutes < 1 || minutes > 240) throw httpError(400, 'Session length must be 1 to 240 minutes.');
    const label = typeof body.label === 'string' ? body.label.slice(0, 60) : 'Session';
    return send(res, 200, await changeUser(req, (user, today) => progress.applySession(user.progress, { today, minutes, label })));
  }

  const lesson = pathname.match(LESSON_ROUTE);
  if (lesson && method === 'POST') {
    const index = LESSONS.findIndex(l => l.id === lesson[1]);
    if (index === -1) throw httpError(404, 'Lesson not found.');
    return send(res, 200, await changeUser(req, (user, today) => {
      const p = user.progress;
      const item = LESSONS[index];
      if (p.lessonsDone.includes(item.id)) throw httpError(409, 'You already completed this lesson.');
      if (!progress.lessonOpen(p, index, LESSONS)) throw httpError(409, 'Finish the previous lesson first.');
      p.lessonsDone.push(item.id);
      return progress.applySession(p, { today, minutes: item.mins, label: `Lesson ${index + 1} · ${item.title}` });
    }));
  }

  /* ---- Friends ---- */

  if (is('/api/friends', 'GET')) {
    const user = await needUser(req);
    return send(res, 200, { ok: true, friends: await friendList(user), code: user.code });
  }

  if (is('/api/friends', 'POST')) {
    const user = await needUser(req);
    const body = await readJson(req);
    const code = typeof body.code === 'string' ? body.code.trim().toUpperCase() : '';
    if (!/^[A-Z2-9]{8}$/.test(code)) throw httpError(400, 'Friend codes are 8 letters or numbers.');
    if (code === user.code) throw httpError(400, "That's your own code. Share it with a friend instead.");
    const other = await db.getUserByCode(code);
    if (!other) throw httpError(404, 'No one has that code. Check it and try again.');
    if ((user.friends || []).includes(other.id)) throw httpError(409, `You are already friends with ${other.name}.`);
    if ((user.friends || []).length >= MAX_FRIENDS) throw httpError(409, `You can have up to ${MAX_FRIENDS} friends.`);
    await db.updateUser(user.id, (u) => { u.friends = [...new Set([...(u.friends || []), other.id])]; });
    await db.updateUser(other.id, (o) => { o.friends = [...new Set([...(o.friends || []), user.id])]; });
    const fresh = await db.getUserById(user.id);
    return send(res, 200, { ok: true, friends: await friendList(fresh), added: other.name });
  }

  const friend = pathname.match(FRIEND_ROUTE);
  if (friend) {
    const friendId = friend[1];
    const user = await needUser(req);
    if (!(user.friends || []).includes(friendId)) throw httpError(404, 'That person is not in your Circle.');

    if (!friend[2] && method === 'DELETE') {
      await db.updateUser(user.id, (u) => { u.friends = (u.friends || []).filter(x => x !== friendId); });
      await db.updateUser(friendId, (f) => { f.friends = (f.friends || []).filter(x => x !== user.id); });
      const fresh = await db.getUserById(user.id);
      return send(res, 200, { ok: true, friends: await friendList(fresh) });
    }

    if (friend[2] && method === 'POST') {
      const today = todayFor(user);
      if (user.progress.kudosSent[friendId] === today) throw httpError(409, 'You already sent kudos to this friend today.');
      const sent = await db.updateUser(friendId, (f) => {
        const list = [{ from: user.name, fromId: user.id, date: today, at: new Date().toISOString() }, ...(f.progress.kudosReceived || [])];
        f.progress.kudosReceived = list.slice(0, 50);
        return true;
      });
      if (!sent) throw httpError(404, 'That friend no longer has an account.');
      await db.updateUser(user.id, (u) => { u.progress.kudosSent[friendId] = todayFor(u); });
      const fresh = await db.getUserById(user.id);
      return send(res, 200, { ok: true, friends: await friendList(fresh), me: mePayload(fresh) });
    }
  }

  /* ---- Demo tools (off for real users; see DEMO_TOOLS) ---- */

  if (pathname.startsWith('/api/demo/') && method === 'POST') {
    if (!DEMO_TOOLS) throw httpError(404, 'API route not found.');
    const { id } = await needUser(req);
    const action = pathname.slice('/api/demo/'.length);
    const result = await db.updateUser(id, (user) => {
      const p = user.progress;
      let outcome = {};
      if (action === 'next-day') {
        user.demoOffset = (user.demoOffset || 0) + 1;
        const today = todayFor(user);
        progress.settleStreak(p, today);
        outcome = progress.applySession(p, { today, minutes: 10, label: 'Demo session' });
      } else if (action === 'jump') {
        const today = todayFor(user);
        progress.settleStreak(p, today);
        if (p.streak < progress.DAYS_PER_LEVEL) { p.streak = progress.DAYS_PER_LEVEL; p.lastActive = today; }
        const level = progress.levelFor(p.streak);
        outcome = { leveledUp: level > p.level ? level : null };
        if (outcome.leveledUp !== null) p.level = level;
      } else if (action === 'reset') {
        user.progress = progress.newProgress();
        user.demoOffset = 0;
      } else {
        throw httpError(404, 'API route not found.');
      }
      outcome = { ...outcome, newAchievements: grantNew(p, achievementContext(user), new Date()) };
      return { outcome, me: mePayload(user) };
    });
    if (!result) throw httpError(404, 'Account not found.');
    return send(res, 200, { ok: true, ...result.outcome, me: result.me });
  }

  /* ---- Nearby gyms and shops ---- */

  if (is('/api/nearby', 'GET')) {
    const user = await needUser(req);
    if (nearbyLimited(user.id)) throw httpError(429, 'Too many searches. Please wait a minute and try again.');
    const q = new URL(req.url, 'http://local').searchParams;
    const places = await findNearby({ kind: q.get('kind'), lat: Number(q.get('lat')), lng: Number(q.get('lng')), radius: Number(q.get('radius') || 2000) });
    return send(res, 200, {
      ok: true, places,
      note: 'Places come from OpenStreetMap. Opening hours and stock are not checked, so call ahead.'
    });
  }

  /* ---- Food log (totals are shown only if the user switches them on) ---- */

  if (is('/api/nutrition', 'GET')) {
    const user = await needUser(req);
    return send(res, 200, nutritionView(user, todayFor(user)));
  }

  if (is('/api/nutrition/consent', 'POST')) {
    const body = await readJson(req);
    if (typeof body.agree !== 'boolean') throw httpError(400, 'Please answer yes or no.');
    return send(res, 200, await changeUser(req, (user) => {
      user.nutritionConsent = body.agree;
      if (!body.agree) {
        // Turning off also deletes the food data, as promised on the consent screen.
        user.meals = []; user.plan = null; user.planChecks = {}; user.health = null;
      }
    }));
  }

  if (is('/api/meals', 'POST')) {
    const body = await readJson(req);
    const food = findFood(body.foodId);
    if (!food) throw httpError(400, 'Choose a food from the list.');
    if (!MEALS.includes(body.meal)) throw httpError(400, 'Choose breakfast, lunch, dinner or snack.');
    const servings = Number(body.servings ?? 1);
    if (!Number.isFinite(servings) || servings < 0.5 || servings > 10) throw httpError(400, 'Servings must be between 0.5 and 10.');
    return send(res, 200, await changeUser(req, (user, today) => {
      if (!user.nutritionConsent) throw httpError(403, 'Turn on the food log first, so we can save what you eat.');
      user.meals = user.meals || [];
      user.meals.push({ id: crypto.randomUUID(), date: today, meal: body.meal, foodId: food.id, name: food.name, servings, kcal: Math.round(food.kcal * servings), at: new Date().toISOString() });
      user.meals = user.meals.slice(-2000);
    }));
  }

  const mealRoute = pathname.match(/^\/api\/meals\/([A-Za-z0-9-]{1,64})$/);
  if (mealRoute && method === 'DELETE') {
    return send(res, 200, await changeUser(req, (user) => {
      user.meals = (user.meals || []).filter(m => m.id !== mealRoute[1]);
    }));
  }

  /* ---- Doctor's plan: stored exactly as uploaded, shown as a daily checklist ---- */

  if (is('/api/plan', 'PUT')) {
    const body = await readJson(req);
    if (body.consent !== true) throw httpError(400, 'Please confirm you agree before uploading your plan.');
    const text = typeof body.text === 'string' ? body.text.trim() : '';
    if (text.length < 10 || text.length > 4000) throw httpError(400, 'Your plan should be 10 to 4000 characters.');
    return send(res, 200, await changeUser(req, (user) => {
      user.nutritionConsent = true;
      user.plan = { text, uploadedAt: new Date().toISOString(), items: planItems(text) };
      user.planChecks = {};
    }));
  }

  if (is('/api/plan', 'DELETE')) {
    return send(res, 200, await changeUser(req, (user) => { user.plan = null; user.planChecks = {}; }));
  }

  if (is('/api/plan/check', 'POST')) {
    const body = await readJson(req);
    const item = Number(body.item);
    return send(res, 200, await changeUser(req, (user, today) => {
      if (!user.plan) throw httpError(404, 'No plan uploaded yet.');
      if (!Number.isInteger(item) || item < 0 || item >= user.plan.items.length) throw httpError(400, 'Unknown plan item.');
      user.planChecks = user.planChecks || {};
      const done = new Set(user.planChecks[today] || []);
      if (body.done === false) done.delete(item); else done.add(item);
      user.planChecks[today] = [...done];
      // Keep the last 60 days only.
      const days = Object.keys(user.planChecks).sort();
      for (const old of days.slice(0, Math.max(0, days.length - 60))) delete user.planChecks[old];
    }));
  }

  /* ---- Optional details (weight, goal, workout hours) ---- */

  if (is('/api/health', 'PUT')) {
    const body = await readJson(req);
    if (body.consent !== true) throw httpError(400, 'Please confirm you agree before saving your details.');
    const weightKg = Number(body.weightKg), goalMonths = Number(body.goalMonths), workoutHoursPerWeek = Number(body.workoutHoursPerWeek);
    if (!(weightKg >= 20 && weightKg <= 400)) throw httpError(400, 'Weight must be between 20 and 400 kg.');
    if (!(goalMonths >= 1 && goalMonths <= 60)) throw httpError(400, 'Goal must be 1 to 60 months.');
    if (!(workoutHoursPerWeek >= 0 && workoutHoursPerWeek <= 40)) throw httpError(400, 'Workout hours must be 0 to 40 a week.');
    return send(res, 200, await changeUser(req, (user) => {
      user.nutritionConsent = true;
      user.health = { weightKg, goalMonths, workoutHoursPerWeek, updatedAt: new Date().toISOString() };
    }));
  }

  if (is('/api/health', 'DELETE')) {
    return send(res, 200, await changeUser(req, (user) => { user.health = null; }));
  }

  /* ---- Achievements: shared only when the user chooses ---- */

  const achievementRoute = pathname.match(/^\/api\/achievements\/([a-z0-9-]{1,40})\/(share|unshare)$/);
  if (achievementRoute && method === 'POST') {
    return send(res, 200, await changeUser(req, (user) => {
      const a = (user.progress.achievements || []).find(x => x.id === achievementRoute[1]);
      if (!a) throw httpError(404, 'Achievement not found.');
      a.shared = achievementRoute[2] === 'share';
    }));
  }

  if (is('/api/feed', 'GET')) {
    const user = await needUser(req);
    const posts = [];
    for (const id of user.friends || []) {
      const f = await db.getUserById(id);
      if (!f) continue;
      for (const a of (f.progress.achievements || []).filter(x => x.shared).slice(-5)) {
        posts.push({ id: a.id, fromId: f.id, from: f.name, title: a.title, detail: a.detail, at: a.at });
      }
    }
    posts.sort((x, y) => y.at.localeCompare(x.at));
    return send(res, 200, { ok: true, posts: posts.slice(0, 30) });
  }

  if (is('/api/chat', 'POST')) return handleChat(req, res);

  throw httpError(404, 'API route not found.');
}

let dummy = null;
async function dummyHash() {
  if (!dummy) dummy = await auth.hashPassword('activeverse-dummy-password');
  return dummy;
}

/* ---------- Static files ---------- */

const mimeTypes = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.webp': 'image/webp', '.svg': 'image/svg+xml'
};

function serveStatic(req, res, pathname) {
  let decoded;
  try {
    decoded = pathname === '/' ? 'index.html' : decodeURIComponent(pathname.slice(1));
  } catch {
    return send(res, 400, { error: 'Malformed URL.' });
  }
  const fullPath = path.resolve(ROOT, path.normalize(decoded));
  const allowed = fullPath === path.join(ROOT, 'index.html') || fullPath.startsWith(path.join(ROOT, 'assets') + path.sep);
  if (!allowed) return send(res, fullPath.startsWith(ROOT + path.sep) ? 404 : 403, { error: fullPath.startsWith(ROOT + path.sep) ? 'Not found.' : 'Forbidden.' });
  fs.readFile(fullPath, (error, file) => {
    if (error) return send(res, 404, { error: 'Not found.' });
    res.writeHead(200, {
      'Content-Type': mimeTypes[path.extname(fullPath).toLowerCase()] || 'application/octet-stream',
      'Content-Length': file.length,
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'X-Frame-Options': 'SAMEORIGIN',
      'Permissions-Policy': 'camera=(), microphone=(), geolocation=(self)',
      'Strict-Transport-Security': 'max-age=31536000',
      'Content-Security-Policy': "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; frame-src https://www.youtube-nocookie.com; script-src 'self' 'unsafe-inline'; connect-src 'self'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'"
    });
    res.end(file);
  });
}

/* ---------- Server ---------- */

process.on('unhandledRejection', error => console.error('Unhandled request error:', error));

const server = http.createServer(async (req, res) => {
  let url;
  try { url = new URL(req.url, 'http://local'); }
  catch { return send(res, 400, { error: 'Invalid URL.' }); }
  try {
    if (url.pathname.startsWith('/api/') || url.pathname === '/healthz') return await handleApi(req, res, url.pathname);
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, { error: 'Method not allowed.' });
    return serveStatic(req, res, url.pathname);
  } catch (error) {
    if (error.status) return send(res, error.status, { error: error.message });
    console.error('Server error:', error);
    return send(res, 500, { error: 'Something went wrong on our side. Please try again.' });
  }
});

async function start() {
  db = await createDb({ databaseUrl: DATABASE_URL, dataFile: path.join(DATA_DIR, 'activeverse.json') });
  const sweep = setInterval(() => { db.purgeExpiredSessions().catch(() => {}); }, 3600_000);
  sweep.unref();
  server.listen(PORT, HOST, () => {
    console.log(`\nACTIVEVERSE running at ${APP_URL} (listening on ${HOST}:${PORT})`);
    console.log(`Database: ${db.kind === 'postgres' ? 'Postgres' : 'JSON file in ' + DATA_DIR}`);
    console.log(`Email: ${mailer.configured ? 'Resend' : 'development (links printed to the console)'}`);
    console.log(`Sensei: ${XAI_API_KEY ? 'live AI' : 'demo replies'} · Demo tools: ${DEMO_TOOLS ? 'on' : 'off'}`);
    console.log('Press Ctrl+C to stop.\n');
  });
}

async function shutdown() {
  server.close();
  if (db) await db.close().catch(() => {});
  process.exit(0);
}

if (require.main === module) {
  start().catch((error) => { console.error(error.message); process.exit(1); });
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

module.exports = { server, start };
