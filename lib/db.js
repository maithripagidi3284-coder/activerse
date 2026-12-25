'use strict';

/**
 * Data access for Activeverse. Two backends, one interface:
 *   - Postgres (production): set DATABASE_URL.
 *   - JSON file (local development and tests): default, stored in DATA_DIR.
 *
 * Users are stored as one document each. Mutations run under a per-user lock
 * (a row lock in Postgres, a write queue in the JSON file), so two requests
 * cannot overwrite each other's changes.
 */

const fs = require('node:fs');
const path = require('node:path');

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id          TEXT PRIMARY KEY,
  email       TEXT UNIQUE NOT NULL,
  code        TEXT UNIQUE NOT NULL,
  data        JSONB NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash  TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at  TIMESTAMPTZ NOT NULL
);
CREATE TABLE IF NOT EXISTS tokens (
  token_hash  TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind        TEXT NOT NULL,
  expires_at  TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id);
CREATE INDEX IF NOT EXISTS tokens_user ON tokens(user_id);
`;

/* ---------- JSON file backend ---------- */

function createJsonDb(file) {
  let data = { users: {}, sessions: {}, tokens: {} };
  let queue = Promise.resolve();

  const flush = async () => {
    const tmp = file + '.tmp';
    await fs.promises.writeFile(tmp, JSON.stringify(data), { encoding: 'utf8', mode: 0o600 });
    await fs.promises.rename(tmp, file);
  };
  const serial = (job) => {
    const run = queue.then(job);
    queue = run.catch(() => {});
    return run;
  };
  const byEmail = (email) => Object.values(data.users).find(u => u.email === email) || null;
  const byCode = (code) => Object.values(data.users).find(u => u.code === code) || null;

  return {
    kind: 'json',
    async init() {
      await fs.promises.mkdir(path.dirname(file), { recursive: true });
      try {
        const parsed = JSON.parse(await fs.promises.readFile(file, 'utf8'));
        data = { users: parsed.users || {}, sessions: parsed.sessions || {}, tokens: parsed.tokens || {} };
      } catch (error) {
        if (error.code === 'ENOENT') return;
        if (error instanceof SyntaxError) throw new Error(`Data file ${file} is not valid JSON. Fix or restore it before starting, so user data is not overwritten.`);
        throw error;
      }
    },
    async close() {},
    async ping() { return true; },
    getUserById: async (id) => data.users[id] || null,
    getUserByEmail: async (email) => byEmail(email),
    getUserByCode: async (code) => byCode(code),
    // Returns false if the email is taken.
    insertUser: (user) => serial(async () => {
      if (byEmail(user.email)) return false;
      data.users[user.id] = user;
      await flush();
      return true;
    }),
    // Runs fn(user) on the stored user under the lock. Returns fn's result, or null if the user is gone.
    updateUser: (id, fn) => serial(async () => {
      const user = data.users[id];
      if (!user) return null;
      const result = await fn(user);
      await flush();
      return result;
    }),
    deleteUser: (id) => serial(async () => {
      delete data.users[id];
      for (const [k, s] of Object.entries(data.sessions)) if (s.userId === id) delete data.sessions[k];
      for (const [k, t] of Object.entries(data.tokens)) if (t.userId === id) delete data.tokens[k];
      await flush();
    }),
    getSession: async (hash) => data.sessions[hash] || null,
    insertSession: (hash, userId, expiresAt) => serial(async () => {
      data.sessions[hash] = { userId, expiresAt };
      await flush();
    }),
    deleteSession: (hash) => serial(async () => { delete data.sessions[hash]; await flush(); }),
    deleteSessionsForUser: (userId) => serial(async () => {
      for (const [k, s] of Object.entries(data.sessions)) if (s.userId === userId) delete data.sessions[k];
      await flush();
    }),
    purgeExpiredSessions: () => serial(async () => {
      const now = Date.now();
      for (const [k, s] of Object.entries(data.sessions)) if (s.expiresAt < now) delete data.sessions[k];
      await flush();
    }),
    insertToken: (hash, userId, kind, expiresAt) => serial(async () => {
      // A new token of the same kind replaces older ones for that user.
      for (const [k, t] of Object.entries(data.tokens)) if (t.userId === userId && t.kind === kind) delete data.tokens[k];
      data.tokens[hash] = { userId, kind, expiresAt };
      await flush();
    }),
    // Single use: returns the user id if the token is valid, and deletes it either way.
    takeToken: (hash, kind) => serial(async () => {
      const t = data.tokens[hash];
      if (!t || t.kind !== kind) return null;
      delete data.tokens[hash];
      await flush();
      return t.expiresAt >= Date.now() ? t.userId : null;
    })
  };
}

/* ---------- Postgres backend ---------- */

async function createPgDb(connectionString) {
  const { Pool } = require('pg');
  const pool = new Pool({ connectionString, max: 10, ssl: process.env.DATABASE_SSL === '0' ? false : (process.env.DATABASE_SSL === '1' ? { rejectUnauthorized: false } : undefined) });

  const withTx = async (fn) => {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const result = await fn(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {});
      throw error;
    } finally {
      client.release();
    }
  };

  return {
    kind: 'postgres',
    async init() {
      await pool.query(SCHEMA);
    },
    async close() { await pool.end(); },
    async ping() { await pool.query('SELECT 1'); return true; },
    getUserById: async (id) => {
      const r = await pool.query('SELECT data FROM users WHERE id = $1', [id]);
      return r.rows[0] ? r.rows[0].data : null;
    },
    getUserByEmail: async (email) => {
      const r = await pool.query('SELECT data FROM users WHERE email = $1', [email]);
      return r.rows[0] ? r.rows[0].data : null;
    },
    getUserByCode: async (code) => {
      const r = await pool.query('SELECT data FROM users WHERE code = $1', [code]);
      return r.rows[0] ? r.rows[0].data : null;
    },
    insertUser: async (user) => {
      const r = await pool.query(
        'INSERT INTO users (id, email, code, data) VALUES ($1, $2, $3, $4) ON CONFLICT (email) DO NOTHING RETURNING id',
        [user.id, user.email, user.code, user]
      );
      return r.rowCount === 1;
    },
    updateUser: (id, fn) => withTx(async (client) => {
      const r = await client.query('SELECT data FROM users WHERE id = $1 FOR UPDATE', [id]);
      if (!r.rows[0]) return null;
      const user = r.rows[0].data;
      const result = await fn(user);
      await client.query('UPDATE users SET data = $2 WHERE id = $1', [id, user]);
      return result;
    }),
    deleteUser: async (id) => { await pool.query('DELETE FROM users WHERE id = $1', [id]); },
    getSession: async (hash) => {
      const r = await pool.query('SELECT user_id AS "userId", expires_at AS "expiresAt" FROM sessions WHERE token_hash = $1', [hash]);
      return r.rows[0] ? { userId: r.rows[0].userId, expiresAt: new Date(r.rows[0].expiresAt).getTime() } : null;
    },
    insertSession: async (hash, userId, expiresAt) => {
      await pool.query('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, $3)', [hash, userId, new Date(expiresAt)]);
    },
    deleteSession: async (hash) => { await pool.query('DELETE FROM sessions WHERE token_hash = $1', [hash]); },
    deleteSessionsForUser: async (userId) => { await pool.query('DELETE FROM sessions WHERE user_id = $1', [userId]); },
    purgeExpiredSessions: async () => { await pool.query('DELETE FROM sessions WHERE expires_at < now()'); },
    insertToken: async (hash, userId, kind, expiresAt) => withTx(async (client) => {
      await client.query('DELETE FROM tokens WHERE user_id = $1 AND kind = $2', [userId, kind]);
      await client.query('INSERT INTO tokens (token_hash, user_id, kind, expires_at) VALUES ($1, $2, $3, $4)', [hash, userId, kind, new Date(expiresAt)]);
    }),
    takeToken: async (hash, kind) => withTx(async (client) => {
      const r = await client.query('DELETE FROM tokens WHERE token_hash = $1 AND kind = $2 RETURNING user_id AS "userId", expires_at AS "expiresAt"', [hash, kind]);
      if (!r.rows[0]) return null;
      return new Date(r.rows[0].expiresAt).getTime() >= Date.now() ? r.rows[0].userId : null;
    })
  };
}

async function createDb({ databaseUrl, dataFile }) {
  const db = databaseUrl ? await createPgDb(databaseUrl) : createJsonDb(dataFile);
  await db.init();
  return db;
}

module.exports = { createDb };
