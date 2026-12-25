'use strict';

const crypto = require('node:crypto');
const { promisify } = require('node:util');

const scrypt = promisify(crypto.scrypt);
// Friend codes avoid look-alike characters (no 0/O, 1/I/L).
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const SESSION_DAYS = 30;
const COOKIE = 'av_session';

async function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const key = await scrypt(password, salt, 64);
  return `scrypt$${salt.toString('base64')}$${key.toString('base64')}`;
}

async function verifyPassword(password, stored) {
  const parts = typeof stored === 'string' ? stored.split('$') : [];
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const expected = Buffer.from(parts[2], 'base64');
  const actual = await scrypt(password, Buffer.from(parts[1], 'base64'), expected.length);
  return crypto.timingSafeEqual(actual, expected);
}

function newCode() {
  const bytes = crypto.randomBytes(8);
  let out = '';
  for (const b of bytes) out += CODE_ALPHABET[b % CODE_ALPHABET.length];
  return out;
}

// Tokens for email links. Only the hash is stored, and each token can be used once.
function newEmailToken() {
  const token = crypto.randomBytes(32).toString('base64url');
  return { token, hash: hashSessionToken(token) };
}

function newSessionToken() {
  return crypto.randomBytes(32).toString('base64url');
}

// Only a hash of the session token is stored, so a leaked data file cannot be used to log in.
function hashSessionToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function parseCookies(header) {
  const out = {};
  for (const part of String(header || '').split(';')) {
    const i = part.indexOf('=');
    if (i < 1) continue;
    out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

function sessionCookie(token, { secure }) {
  const parts = [`${COOKIE}=${encodeURIComponent(token)}`, 'Path=/', 'HttpOnly', 'SameSite=Lax', `Max-Age=${SESSION_DAYS * 86400}`];
  if (secure) parts.push('Secure');
  return parts.join('; ');
}

function clearSessionCookie({ secure }) {
  const parts = [`${COOKIE}=`, 'Path=/', 'HttpOnly', 'SameSite=Lax', 'Max-Age=0'];
  if (secure) parts.push('Secure');
  return parts.join('; ');
}

function validSignup({ name, email, password, timezone }) {
  const errors = [];
  const cleanName = typeof name === 'string' ? name.trim() : '';
  const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
  const cleanPassword = typeof password === 'string' ? password : '';
  if (cleanName.length < 1 || cleanName.length > 30) errors.push('Please enter a name (1–30 characters).');
  if (cleanEmail.length > 120 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) errors.push('Please enter a valid email address.');
  if (cleanPassword.length < 8 || cleanPassword.length > 200) errors.push('Your password must be at least 8 characters.');
  return { errors, name: cleanName, email: cleanEmail, password: cleanPassword, timezone: validTimezone(timezone) };
}

function validTimezone(tz) {
  if (typeof tz !== 'string' || tz.length > 60) return 'UTC';
  try {
    new Intl.DateTimeFormat('en-CA', { timeZone: tz });
    return tz;
  } catch {
    return 'UTC';
  }
}

// Calendar date ('YYYY-MM-DD') for a timezone at a moment in time.
function localDate(timezone, now = Date.now()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(now));
}

module.exports = {
  COOKIE, SESSION_DAYS,
  hashPassword, verifyPassword, newSessionToken, hashSessionToken, newCode, newEmailToken,
  parseCookies, sessionCookie, clearSessionCookie, validSignup, validTimezone, localDate
};
