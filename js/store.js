/* Speicher: im claude.ai-Artifact privat im Konto (db-Capability),
   sonst im Browser (localStorage). Schreibt jede Notiz gebündelt und
   nie zweimal gleichzeitig. */
(function () {
  'use strict';

  const VAULT_KEY = 'autor.vault.v1';

  function readJSON(key) {
    try { const raw = localStorage.getItem(key); return raw ? JSON.parse(raw) : null; } catch (e) { return null; }
  }
  function writeJSON(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch (e) { return false; }
  }

  const pick = n => ({
    title: n.title, type: n.type, aliases: n.aliases.slice(), body: n.body,
    created: n.created, updated: n.updated
  });

  function localAdapter(getNotes) {
    let writable = true;
    try { localStorage.setItem('autor.probe', '1'); localStorage.removeItem('autor.probe'); } catch (e) { writable = false; }
    const saveAll = async () => {
      const ok = writeJSON(VAULT_KEY, { v: 1, notes: getNotes().map(n => Object.assign({ id: n.id }, pick(n))) });
      if (!ok) throw Object.assign(new Error('Browser-Speicher ist voll oder gesperrt.'), { code: 'local' });
    };
    return {
      kind: writable ? 'local' : 'memory',
      async load() { const d = readJSON(VAULT_KEY); return d && Array.isArray(d.notes) ? d.notes : []; },
      put: writable ? saveAll : async () => {},
      remove: writable ? saveAll : async () => {},
      saveAll
    };
  }

  function dbAdapter(db, uid) {
    const col = db.collection('data/users/' + uid);
    const retry = async fn => {
      try { return await fn(); } catch (e) {
        if (e && e.code === 'unavailable') {
          await new Promise(r => setTimeout(r, 400 + Math.random() * 800));
          return fn();
        }
        throw e;
      }
    };
    return {
      kind: 'db',
      async load() {
        const snap = await retry(() => col.limit(1000).get());
        return snap.docs.filter(d => d.exists).map(d => {
          const v = d.data() || {};
          return Object.assign({}, v, { id: d.id, aliases: Array.isArray(v.aliases) ? v.aliases.slice() : [] });
        });
      },
      put: n => retry(() => col.doc(n.id).set(pick(n))),
      remove: id => retry(() => col.doc(id).delete())
    };
  }

  async function init(getNotes) {
    const c = window.claude;
    if (c && typeof c.use === 'function') {
      try {
        const [db, user] = await Promise.all([c.use('db'), c.use('user')]);
        const uid = user && typeof user.id === 'function' ? await user.id() : null;
        if (db && uid) return dbAdapter(db, uid);
      } catch (e) { /* weiter mit Browser-Speicher */ }
    }
    return localAdapter(getNotes);
  }

  // Bündelt Änderungen pro Notiz; höchstens 4 Schreibvorgänge parallel.
  function saver(adapterRef, onState) {
    const timers = new Map();
    const pending = new Map(); // id -> note | {deleted:true}
    const running = new Map();
    let active = 0;
    const queue = [];

    const report = () => onState(pending.size || running.size ? 'saving' : 'saved');

    function slot() {
      if (active < 4) { active++; return Promise.resolve(); }
      return new Promise(r => queue.push(r));
    }
    function release() { active--; const next = queue.shift(); if (next) { active++; next(); } }

    async function flush(id) {
      clearTimeout(timers.get(id));
      timers.delete(id);
      if (running.has(id)) { await running.get(id); if (!pending.has(id)) return; }
      const job = pending.get(id);
      if (!job) return;
      pending.delete(id);
      const adapter = adapterRef();
      const p = (async () => {
        await slot();
        try {
          if (job.deleted) await adapter.remove(id); else await adapter.put(job);
        } catch (e) {
          onState('error', e, job.deleted ? null : job);
        } finally { release(); }
      })();
      running.set(id, p);
      await p;
      running.delete(id);
      report();
    }

    return {
      schedule(note, delay = 700) {
        pending.set(note.id, note);
        clearTimeout(timers.get(note.id));
        timers.set(note.id, setTimeout(() => flush(note.id), delay));
        onState('saving');
      },
      remove(id) {
        pending.set(id, { deleted: true });
        clearTimeout(timers.get(id));
        flush(id);
        onState('saving');
      },
      flushAll() { [...pending.keys()].forEach(id => flush(id)); },
      busy: () => pending.size > 0 || running.size > 0
    };
  }

  window.AutorStore = { init, saver, readJSON, writeJSON, localAdapter };
})();
