'use strict';
// Starts the real server on a port with a throwaway data folder, for tests.
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

async function startServer(port, extraEnv = {}, existingDataDir = null) {
  const dataDir = existingDataDir || fs.mkdtempSync(path.join(os.tmpdir(), 'activeverse-test-'));
  const env = { ...process.env, NODE_ENV: 'test', PORT: String(port), HOST: '127.0.0.1', DATA_DIR: dataDir, XAI_API_KEY: '', RESEND_API_KEY: '', DATABASE_URL: process.env.TEST_DATABASE_URL || '', ...extraEnv };
  if (!env.DATABASE_URL) delete env.DATABASE_URL;
  const proc = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], { env, stdio: ['ignore', 'pipe', 'pipe'] });
  let stderr = '';
  proc.stderr.on('data', d => { stderr += d; });
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 100; i++) {
    if (proc.exitCode !== null) throw new Error('Test server exited early: ' + stderr);
    try { const r = await fetch(base + '/api/status'); if (r.ok) break; } catch (_) {}
    await new Promise(r => setTimeout(r, 50));
    if (i === 99) { proc.kill(); throw new Error('Server did not start: ' + stderr); }
  }
  return {
    base, dataDir,
    stop: () => new Promise(resolve => {
      if (proc.exitCode !== null || proc.signalCode !== null) return resolve(); // already stopped
      proc.once('exit', resolve);
      proc.kill();
    }),
    stderr: () => stderr
  };
}

// Minimal cookie-aware client, so tests behave like a browser.
function makeClient(base) {
  let cookie = '';
  async function request(method, pathname, body) {
    const headers = {};
    if (cookie) headers.cookie = cookie;
    if (body !== undefined) headers['content-type'] = 'application/json';
    const res = await fetch(base + pathname, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    const set = res.headers.getSetCookie ? res.headers.getSetCookie() : [res.headers.get('set-cookie')].filter(Boolean);
    for (const c of set) {
      const pair = c.split(';')[0];
      if (pair.startsWith('av_session=')) cookie = pair === 'av_session=' ? '' : pair;
    }
    const data = await res.json().catch(() => ({}));
    return { status: res.status, ok: res.ok, data, headers: res.headers };
  }
  return {
    request,
    get: (p) => request('GET', p),
    post: (p, b = {}) => request('POST', p, b),
    patch: (p, b) => request('PATCH', p, b),
    put: (p, b) => request('PUT', p, b),
    del: (p, b) => request('DELETE', p, b),
    clearCookie: () => { cookie = ''; },
    hasCookie: () => Boolean(cookie)
  };
}

// A free-ish port per test run, so a stale server can never be mistaken for this one.
const randomPort = () => 20000 + Math.floor(Math.random() * 20000);

// The latest email sent to an address, read from the test outbox.
function latestEmail(dataDir, to, subjectPart) {
  const file = path.join(dataDir, 'outbox.jsonl');
  if (!fs.existsSync(file)) return null;
  const lines = fs.readFileSync(file, 'utf8').trim().split('\n').map(l => JSON.parse(l));
  return lines.reverse().find(m => m.to === to && (!subjectPart || m.subject.includes(subjectPart))) || null;
}
const tokenFrom = (email, param) => {
  const m = email && email.text.match(new RegExp('[?&]' + param + '=([A-Za-z0-9_-]+)'));
  return m ? m[1] : null;
};

module.exports = { startServer, makeClient, randomPort, latestEmail, tokenFrom };
