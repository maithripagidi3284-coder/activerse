'use strict';

/**
 * Sends email through Resend's HTTP API (no SDK needed).
 * Without RESEND_API_KEY, emails are kept in memory (`outbox`) and, outside tests and
 * production, printed to the console so you can click the links while developing.
 * The server refuses to start in production without a key, so users never miss emails silently.
 */
function createMailer({ apiKey, from, log = true, outboxFile = '' }) {
  const outbox = [];

  async function send({ to, subject, text }) {
    if (!apiKey) {
      outbox.push({ to, subject, text, at: Date.now() });
      // Tests read emails from this file, the same way they would reach a real inbox.
      if (outboxFile) require('node:fs').appendFileSync(outboxFile, JSON.stringify({ to, subject, text }) + '\n');
      if (log) console.log(`\n[dev email] to ${to}\n  ${subject}\n  ${text}\n`);
      return { delivered: false };
    }
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from, to: [to], subject, text })
    });
    if (!res.ok) throw new Error(`Email provider returned ${res.status}.`);
    return { delivered: true };
  }

  return { send, outbox, configured: Boolean(apiKey) };
}

module.exports = { createMailer };
