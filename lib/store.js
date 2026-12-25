'use strict';

const fs = require('node:fs');
const path = require('node:path');

/**
 * Small persistent store: one JSON file, kept in memory.
 * - Writes are queued one at a time, so concurrent requests cannot interleave.
 * - Each write goes to a temp file first, then replaces the real file (atomic on POSIX).
 * - If the file exists but cannot be parsed, startup fails loudly instead of
 *   silently starting empty and overwriting real user data.
 * Swap this module for Postgres or similar later; the rest of the app only calls read/write.
 */
class JsonStore {
  constructor(file) {
    this.file = file;
    this.data = { users: {}, emails: {}, sessions: {} };
    this.queue = Promise.resolve();
  }

  async load() {
    await fs.promises.mkdir(path.dirname(this.file), { recursive: true });
    let raw;
    try {
      raw = await fs.promises.readFile(this.file, 'utf8');
    } catch (error) {
      if (error.code === 'ENOENT') return this;
      throw error;
    }
    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch {
      throw new Error(`Data file ${this.file} is not valid JSON. Fix or restore it before starting, so user data is not overwritten.`);
    }
    this.data = {
      users: parsed.users || {},
      emails: parsed.emails || {},
      sessions: parsed.sessions || {}
    };
    return this;
  }

  // Run `mutator(data)` after all earlier writes finish. Save only if it resolves.
  // Mutators must validate before they change anything.
  write(mutator, { save = true } = {}) {
    const job = this.queue.then(async () => {
      const result = await mutator(this.data);
      if (save) await this.flush();
      return result;
    });
    this.queue = job.catch(() => {});
    return job;
  }

  async flush() {
    const tmp = this.file + '.tmp';
    await fs.promises.writeFile(tmp, JSON.stringify(this.data), { encoding: 'utf8', mode: 0o600 });
    await fs.promises.rename(tmp, this.file);
  }
}

module.exports = { JsonStore };
