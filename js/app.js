/* Autor: Notizbuch für Romane. Notizen mit [[Verknüpfungen]], Rückverweisen,
   Graph- und Kartenansicht. Läuft ohne Server. */
(function () {
  'use strict';

  const MD = window.AutorMD, Store = window.AutorStore, Graph = window.AutorGraph, Zip = window.AutorZip;
  const esc = MD.esc;
  const $ = s => document.querySelector(s);

  const TYPES = [
    { id: 'figur', label: 'Figur', plural: 'Figuren', neu: 'Neue Figur' },
    { id: 'ort', label: 'Ort', plural: 'Orte', neu: 'Neuer Ort' },
    { id: 'szene', label: 'Szene', plural: 'Szenen', neu: 'Neue Szene' },
    { id: 'kapitel', label: 'Kapitel', plural: 'Kapitel', neu: 'Neues Kapitel' },
    { id: 'thema', label: 'Thema', plural: 'Themen & Motive', neu: 'Neues Thema' },
    { id: 'objekt', label: 'Objekt', plural: 'Objekte', neu: 'Neues Objekt' },
    { id: 'recherche', label: 'Recherche', plural: 'Recherche', neu: 'Neue Recherche' },
    { id: 'notiz', label: 'Notiz', plural: 'Notizen', neu: 'Neue Notiz' }
  ];
  const TYPE = Object.fromEntries(TYPES.map(t => [t.id, t]));
  const LABEL_TYPE = [
    [/^(figur|person|charakter|verbündet|gegenspieler|bruder|schwester|mutter|vater|nichte|neffe|enkel|freund|wirtin)/i, 'figur'],
    [/^(ort|schauplatz|wohnt|arbeitet)/i, 'ort'], [/^szene/i, 'szene'], [/^kapitel/i, 'kapitel'],
    [/^(thema|motiv)/i, 'thema'], [/^(objekt|gegenstand|fund|requisite)/i, 'objekt'], [/^(recherche|quelle)/i, 'recherche']
  ];
  const MAC = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
  const MOD = MAC ? '⌘' : 'Strg';

  const ui = Object.assign({ current: null, view: 'note', mode: 'edit', collapsed: [], depth: 1 }, Store.readJSON('autor.ui.v1') || {});
  const state = {
    notes: new Map(),
    current: null,
    view: ui.view,
    mode: ui.mode === 'read' ? 'read' : 'edit',
    filter: '',
    collapsed: new Set(ui.collapsed || []),
    depth: ui.depth === 2 ? 2 : 1,
    gf: { types: new Set(TYPES.map(t => t.id)), ghosts: true, orphans: true, q: '' },
    selected: null
  };
  let idx = { byName: new Map(), out: new Map(), back: new Map(), tags: new Map(), adj: new Map(), ghosts: new Map() };
  let adapter = null, saver = null, bigGraph = null, miniGraph = null, toastTimer = 0, reindexTimer = 0;

  const saveUI = () => Store.writeJSON('autor.ui.v1', {
    current: state.current, view: state.view, mode: state.mode, collapsed: [...state.collapsed], depth: state.depth
  });
  const cur = () => state.notes.get(state.current) || null;
  const all = () => [...state.notes.values()];
  const byTitle = (a, b) => a.title.localeCompare(b.title, 'de', { numeric: true });
  const newId = () => 'n' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

  /* ---------- Index ---------- */

  function reindex() {
    const byName = new Map(), out = new Map(), back = new Map(), tags = new Map(), adj = new Map(), ghosts = new Map();
    const notes = all();
    notes.forEach(n => { const k = n.title.trim().toLowerCase(); if (k && !byName.has(k)) byName.set(k, n.id); });
    notes.forEach(n => n.aliases.forEach(a => { const k = a.trim().toLowerCase(); if (k && !byName.has(k)) byName.set(k, n.id); }));
    const link = (a, b) => {
      if (a === b) return;
      if (!adj.has(a)) adj.set(a, new Set());
      if (!adj.has(b)) adj.set(b, new Set());
      adj.get(a).add(b); adj.get(b).add(a);
    };
    notes.forEach(n => {
      const links = MD.parseLinks(n.body).map(l => Object.assign(l, { to: byName.get(l.target.toLowerCase()) || null }));
      out.set(n.id, links);
      links.forEach(l => {
        if (l.to) {
          if (l.to !== n.id) {
            if (!back.has(l.to)) back.set(l.to, []);
            back.get(l.to).push({ from: n.id, line: l.line, label: l.label });
          }
          link(n.id, l.to);
        } else {
          const gid = 'ghost:' + l.target.toLowerCase();
          if (!ghosts.has(gid)) ghosts.set(gid, l.target);
          link(n.id, gid);
        }
      });
      MD.parseTags(n.body).forEach(t => { if (!tags.has(t)) tags.set(t, new Set()); tags.get(t).add(n.id); });
    });
    idx = { byName, out, back, tags, adj, ghosts };
  }
  const resolve = name => idx.byName.get(String(name).trim().toLowerCase()) || null;
  const degree = id => (idx.adj.get(id) || new Set()).size;

  function reindexSoon() {
    clearTimeout(reindexTimer);
    reindexTimer = setTimeout(() => { reindex(); refresh(); }, 250);
  }

  // Alles außer dem Editor neu zeichnen
  function refresh() {
    renderTree();
    if (!state.notes.size) { setView(state.view); return; }
    if (state.view === 'note') { renderMeta(); renderLinks(); if (state.mode === 'read') renderReader(); }
    if (state.view === 'graph') renderGraph();
    if (state.view === 'cards') renderBoard();
  }

  /* ---------- Notizen ändern ---------- */

  function normalize(n) {
    return {
      id: String(n.id || newId()),
      title: String(n.title || 'Unbenannt').slice(0, 200),
      type: TYPE[n.type] ? n.type : 'notiz',
      aliases: Array.isArray(n.aliases) ? n.aliases.map(a => String(a).trim()).filter(Boolean) : [],
      body: String(n.body || ''),
      created: +n.created || Date.now(),
      updated: +n.updated || Date.now()
    };
  }

  function uniqueTitle(t, exceptId) {
    const base = (t || '').replace(/[\[\]|#\n]/g, ' ').replace(/\s+/g, ' ').trim() || 'Unbenannt';
    const taken = new Set(all().filter(n => n.id !== exceptId).map(n => n.title.toLowerCase()));
    let name = base, i = 2;
    while (taken.has(name.toLowerCase())) name = base + ' ' + i++;
    return name;
  }

  function persist(n, delay) { saver.schedule(n, delay); }

  function touch(n, patch, delay) {
    Object.assign(n, patch, { updated: Date.now() });
    persist(n, delay);
  }

  function createNote(data, opts) {
    data = data || {};
    opts = opts || {};
    const now = Date.now();
    const n = normalize({ id: newId(), title: uniqueTitle(data.title || 'Unbenannt'), type: data.type, aliases: data.aliases, body: data.body, created: now, updated: now });
    state.notes.set(n.id, n);
    persist(n, opts.delay != null ? opts.delay : 0);
    if (opts.open !== false) {
      reindex();
      openNote(n.id, { focusTitle: !data.title || data.focusTitle });
    }
    return n;
  }

  function renameNote(n, raw) {
    const next = uniqueTitle(raw, n.id);
    const old = n.title;
    if (next === old) { el.title.value = old; return; }
    const re = new RegExp('\\[\\[\\s*' + MD.escRe(old) + '\\s*(#[^\\]|\\n]*)?(\\|[^\\]\\n]*)?\\]\\]', 'gi');
    let count = 0;
    all().forEach(o => {
      const nb = o.body.replace(re, (m, h, a) => { if (o.id !== n.id) count++; return '[[' + next + (h || '') + (a || '') + ']]'; });
      if (nb !== o.body) touch(o, { body: nb }, 300);
    });
    touch(n, { title: next }, 0);
    el.title.value = next;
    reindex();
    refresh();
    if (count) toast(count + (count === 1 ? ' Verweis' : ' Verweise') + ' auf „' + next + '“ angepasst');
  }

  function deleteNote(n) {
    const copy = Object.assign({}, n, { aliases: n.aliases.slice() });
    state.notes.delete(n.id);
    saver.remove(n.id);
    reindex();
    const next = all().sort((a, b) => b.updated - a.updated)[0];
    state.current = null;
    if (next) openNote(next.id); else { refresh(); setView('note'); }
    toast('„' + copy.title + '“ gelöscht', 'Rückgängig', () => {
      state.notes.set(copy.id, copy);
      persist(copy, 0);
      reindex();
      openNote(copy.id);
    });
  }

  function guessType(target, label) {
    for (const [re, t] of LABEL_TYPE) if (label && re.test(label)) return t;
    if (/^szene\b/i.test(target)) return 'szene';
    if (/^kapitel\b/i.test(target)) return 'kapitel';
    return 'notiz';
  }

  function followLink(target) {
    const id = resolve(target);
    if (id) { openNote(id); return; }
    const n = cur();
    const l = n && (idx.out.get(n.id) || []).find(x => x.target.toLowerCase() === target.toLowerCase());
    createNote({ title: target, type: guessType(target, l && l.label) });
    toast('Neue Notiz „' + target + '“ angelegt');
  }

  /* ---------- Elemente ---------- */

  const el = {
    app: $('#app'), side: $('#side'), scrim: $('#scrim'), tree: $('#tree'), filter: $('#filter'),
    store: $('#store'), storeText: $('#storeText'), saved: $('#saved'),
    viewNote: $('#viewNote'), viewGraph: $('#viewGraph'), viewCards: $('#viewCards'), viewEmpty: $('#viewEmpty'), viewLoading: $('#viewLoading'),
    title: $('#noteTitle'), types: $('#typePicker'), aliases: $('#noteAliases'), tags: $('#noteTags'), tagsRow: $('#tagsRow'),
    editor: $('#editor'), reader: $('#reader'), modeBtn: $('#modeBtn'), delBtn: $('#delBtn'), delConfirm: $('#delConfirm'),
    mini: $('#miniGraph'), backList: $('#backList'), backCount: $('#backCount'), mentionList: $('#mentionList'),
    mentionCount: $('#mentionCount'), outList: $('#outList'), outCount: $('#outCount'), meta: $('#noteMeta'),
    gTypes: $('#gTypes'), gGhosts: $('#gGhosts'), gOrphans: $('#gOrphans'), gSearch: $('#gSearch'), stage: $('#stage'),
    gStats: $('#gStats'), gCard: $('#gCard'), board: $('#board'),
    switcher: $('#switcher'), swIn: $('#swIn'), swList: $('#swList'), help: $('#help'),
    toast: $('#toast'), ac: $('#ac'), importFile: $('#importFile')
  };

  /* ---------- Ansichten ---------- */

  function setView(v) {
    const empty = state.notes.size === 0;
    state.view = v;
    el.viewLoading.hidden = true;
    el.viewEmpty.hidden = !empty;
    el.viewNote.hidden = empty || v !== 'note';
    el.viewGraph.hidden = empty || v !== 'graph';
    el.viewCards.hidden = empty || v !== 'cards';
    document.querySelectorAll('#viewSeg button').forEach(b => {
      b.classList.toggle('on', b.dataset.view === v && !empty);
      b.setAttribute('aria-selected', String(b.dataset.view === v && !empty));
      b.disabled = empty;
    });
    if (!empty) {
      if (v === 'note') renderNote();
      if (v === 'graph') renderGraph();
      if (v === 'cards') renderBoard();
    }
    saveUI();
  }

  function openNote(id, opts) {
    opts = opts || {};
    if (!state.notes.has(id)) return;
    state.current = id;
    hideAC();
    el.delConfirm.hidden = true;
    closeSide();
    if (state.view !== 'note' || !el.viewEmpty.hidden || el.viewNote.hidden) setView('note');
    else renderNote();
    renderTree();
    saveUI();
    el.viewNote.scrollTop = 0;
    el.viewNote.querySelector('.note-col').scrollTop = 0;
    if (opts.focusTitle) { el.title.focus(); el.title.select(); }
  }

  /* ---------- Seitenleiste ---------- */

  function snippetHTML(text, index, length, radius) {
    radius = radius || 48;
    const a = Math.max(0, index - radius), b = Math.min(text.length, index + length + radius);
    return (a > 0 ? '…' : '') + esc(text.slice(a, index)) + '<mark>' + esc(text.substr(index, length)) + '</mark>' +
      esc(text.slice(index + length, b)) + (b < text.length ? '…' : '');
  }

  function renderTree() {
    const q = state.filter.trim().toLowerCase();
    let list = all();
    const snips = new Map();
    if (q.startsWith('#') && q.length > 1) {
      const tag = q.slice(1);
      list = list.filter(n => [...idx.tags.entries()].some(([k, ids]) => k.startsWith(tag) && ids.has(n.id)));
    } else if (q) {
      list = list.filter(n => {
        if (n.title.toLowerCase().includes(q) || n.aliases.some(a => a.toLowerCase().includes(q))) return true;
        const i = n.body.toLowerCase().indexOf(q);
        if (i >= 0) { snips.set(n.id, snippetHTML(n.body.replace(/\n/g, ' '), i, q.length, 30)); return true; }
        return false;
      });
    }
    const html = TYPES.map(t => {
      const ns = list.filter(n => n.type === t.id).sort(byTitle);
      if (!ns.length && q) return '';
      const closed = !q && state.collapsed.has(t.id);
      return '<div class="grp' + (closed ? ' closed' : '') + '" data-t="' + t.id + '">' +
        '<div class="grp-h"><button class="grp-t" data-toggle="' + t.id + '" aria-expanded="' + !closed + '">' +
        '<svg class="chev" viewBox="0 0 12 12" aria-hidden="true"><path d="M3 4.5l3 3 3-3"/></svg>' +
        '<span class="dot"></span><span class="grp-n">' + t.plural + '</span><span class="count">' + ns.length + '</span></button>' +
        '<button class="icon-btn sm grp-add" data-new="' + t.id + '" title="' + t.neu + '" aria-label="' + t.neu + '"><svg viewBox="0 0 20 20"><path d="M10 4v12M4 10h12"/></svg></button></div>' +
        '<ul>' + ns.map(n => '<li data-t="' + n.type + '"><button class="item' + (n.id === state.current ? ' on' : '') + '" data-open="' + n.id + '">' +
          '<span class="item-t">' + esc(n.title) + '</span>' + (snips.has(n.id) ? '<span class="snip">' + snips.get(n.id) + '</span>' : '') +
          '</button></li>').join('') + '</ul></div>';
    }).join('');
    el.tree.innerHTML = html || '<p class="tree-empty">Keine Treffer für „' + esc(state.filter) + '“.</p>';
  }

  function openSide() { el.app.classList.add('side-open'); el.scrim.hidden = false; }
  function closeSide() { el.app.classList.remove('side-open'); el.scrim.hidden = true; }

  /* ---------- Notizansicht ---------- */

  function autosize() {
    el.editor.style.height = 'auto';
    el.editor.style.height = Math.max(el.editor.scrollHeight, 320) + 'px';
  }

  const linkCtx = {
    link(target, display) {
      const id = resolve(target);
      const n = id && state.notes.get(id);
      return '<a href="#" class="wl' + (n ? '' : ' ghost') + '" data-t="' + (n ? n.type : 'ghost') + '" data-target="' + esc(target) + '"' +
        (n ? '' : ' title="Noch nicht angelegt. Klicken zum Anlegen."') + '>' + esc(display) + '</a>';
    }
  };

  function renderNote() {
    const n = cur();
    if (!n) return;
    if (document.activeElement !== el.title) el.title.value = n.title;
    if (document.activeElement !== el.aliases) el.aliases.value = n.aliases.join(', ');
    if (el.editor.value !== n.body) el.editor.value = n.body;
    el.editor.hidden = state.mode === 'read';
    el.reader.hidden = state.mode !== 'read';
    el.modeBtn.innerHTML = state.mode === 'read' ? ICON.edit : ICON.read;
    el.modeBtn.title = (state.mode === 'read' ? 'Bearbeiten' : 'Lesen') + ' (' + MOD + '+E)';
    el.modeBtn.setAttribute('aria-label', state.mode === 'read' ? 'Bearbeiten' : 'Lesen');
    if (state.mode === 'read') renderReader(); else requestAnimationFrame(autosize);
    renderMeta();
    renderLinks();
  }

  function renderReader() {
    const n = cur();
    if (!n) return;
    el.reader.innerHTML = n.body.trim() ? MD.render(n.body, linkCtx) : '<p class="muted">Diese Notiz ist noch leer.</p>';
  }

  function renderMeta() {
    const n = cur();
    if (!n) return;
    el.types.innerHTML = TYPES.map(t => '<button type="button" class="chip' + (t.id === n.type ? ' on' : '') + '" data-t="' + t.id +
      '" data-type="' + t.id + '" aria-pressed="' + (t.id === n.type) + '"><span class="dot"></span>' + t.label + '</button>').join('');
    const tags = MD.parseTags(n.body);
    el.tagsRow.hidden = el.tags.hidden = !tags.length;
    el.tags.innerHTML = tags.map(t => '<button type="button" class="tag" data-tag="' + esc(t) + '">#' + esc(t) + '</button>').join('');
    const words = (n.body.match(/[\p{L}\p{N}]+/gu) || []).length;
    const d = new Date(n.updated);
    el.meta.textContent = words.toLocaleString('de-DE') + ' Wörter · bearbeitet ' +
      d.toLocaleDateString('de-DE', { day: 'numeric', month: 'short' }) + ', ' + d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
  }

  function lineHTML(line) {
    const m = line.match(MD.FIELD);
    if (m && m[2].trim()) return '<span class="fk">' + esc(m[1].trim()) + '</span> ' + MD.inline(m[2], linkCtx);
    return MD.inline(line.replace(/^\s*(?:[-*+]|\d+[.)])\s+(\[[ xX]\]\s+)?/, ''), linkCtx);
  }

  function noteChip(n) {
    return '<span class="dot" data-t="' + n.type + '"></span><span>' + esc(n.title) + '</span>';
  }

  function renderLinks() {
    const n = cur();
    if (!n) return;
    const lines = id => state.notes.get(id).body.split('\n');

    // Rückverweise, gruppiert nach Quelle
    const groups = new Map();
    (idx.back.get(n.id) || []).forEach(b => { if (!groups.has(b.from)) groups.set(b.from, new Set()); groups.get(b.from).add(b.line); });
    el.backCount.textContent = groups.size;
    el.backList.innerHTML = groups.size ? [...groups.entries()].map(([from, ls]) => {
      const src = state.notes.get(from);
      const L = lines(from);
      return '<li class="ref" data-t="' + src.type + '"><button class="ref-t" data-open="' + from + '">' + noteChip(src) + '</button>' +
        [...ls].slice(0, 3).map(i => '<p>' + lineHTML(L[i]) + '</p>').join('') + '</li>';
    }).join('') : '<li class="none">Noch keine Notiz verweist hierher.</li>';

    // Unverlinkte Erwähnungen von Titel und Aliassen
    const names = [n.title, ...n.aliases];
    const ments = [];
    all().forEach(o => {
      if (o.id === n.id) return;
      const hits = MD.findMentions(o.body, names);
      if (hits.length) ments.push({ o, hits });
    });
    ments.sort((a, b) => byTitle(a.o, b.o));
    const total = ments.reduce((s, m) => s + m.hits.length, 0);
    el.mentionCount.textContent = total;
    el.mentionList.innerHTML = ments.length ? ments.map(({ o, hits }) => {
      const flat = o.body.replace(/\n/g, ' ');
      return '<li class="ref" data-t="' + o.type + '"><div class="ref-h"><button class="ref-t" data-open="' + o.id + '">' + noteChip(o) + '</button>' +
        (hits.length > 1 ? '<button class="btn sm" data-linkall="' + o.id + '">Alle verlinken</button>' : '') + '</div>' +
        hits.slice(0, 3).map(h => '<div class="hit"><p>' + snippetHTML(flat, h.index, h.length) + '</p>' +
          '<button class="btn sm" data-linkit="' + o.id + ':' + h.index + ':' + h.length + '">Verlinken</button></div>').join('') + '</li>';
    }).join('') : '<li class="none">Keine unverlinkten Erwähnungen.</li>';

    // Ausgehende Links
    const seen = new Map();
    (idx.out.get(n.id) || []).forEach(l => { const k = l.to || 'ghost:' + l.target.toLowerCase(); if (!seen.has(k)) seen.set(k, l); });
    el.outCount.textContent = seen.size;
    el.outList.innerHTML = seen.size ? [...seen.values()].map(l => {
      const t = l.to && state.notes.get(l.to);
      return t ? '<button class="pill" data-t="' + t.type + '" data-open="' + t.id + '">' + (l.label ? '<small>' + esc(l.label) + '</small>' : '') + esc(t.title) + '</button>'
        : '<button class="pill ghost" data-t="ghost" data-create="' + esc(l.target) + '" title="Noch nicht angelegt">+ ' + esc(l.target) + '</button>';
    }).join('') : '<p class="none">Diese Notiz verlinkt noch nichts. Tippe [[ im Text.</p>';

    renderMini();
  }

  function linkMention(noteId, index, length) {
    const o = state.notes.get(noteId);
    if (!o) return;
    const text = o.body.substr(index, length);
    touch(o, { body: o.body.slice(0, index) + '[[' + text + ']]' + o.body.slice(index + length) }, 300);
    reindex();
    refresh();
  }

  function linkAll(noteId) {
    const o = state.notes.get(noteId), n = cur();
    if (!o || !n) return;
    const hits = MD.findMentions(o.body, [n.title, ...n.aliases]).sort((a, b) => b.index - a.index);
    let body = o.body;
    hits.forEach(h => { body = body.slice(0, h.index) + '[[' + body.substr(h.index, h.length) + ']]' + body.slice(h.index + h.length); });
    touch(o, { body }, 300);
    reindex();
    refresh();
    toast(hits.length + ' Erwähnungen in „' + o.title + '“ verlinkt');
  }

  function toggleTask(line, checked) {
    const n = cur();
    if (!n) return;
    const L = n.body.split('\n');
    if (!L[line] || !/\[( |x|X)\]/.test(L[line])) return;
    L[line] = L[line].replace(/\[( |x|X)\]/, checked ? '[x]' : '[ ]');
    touch(n, { body: L.join('\n') }, 300);
    el.editor.value = n.body;
    renderReader();
  }

  /* ---------- Graphen ---------- */

  function graphNode(id) {
    if (id.startsWith('ghost:')) return { id, title: idx.ghosts.get(id) || id.slice(6), ghost: true, sub: 'noch nicht angelegt' };
    const n = state.notes.get(id);
    return { id, title: n.title, type: n.type, sub: TYPE[n.type].label };
  }

  function graphEdges(ids) {
    const edges = new Map();
    ids.forEach(id => {
      if (id.startsWith('ghost:')) return;
      (idx.out.get(id) || []).forEach(l => {
        const to = l.to || 'ghost:' + l.target.toLowerCase();
        if (to === id || !ids.has(to)) return;
        const key = id < to ? id + '|' + to : to + '|' + id;
        let e = edges.get(key);
        if (!e) { e = { source: id, target: to, labels: new Set(), dirs: new Set() }; edges.set(key, e); }
        e.dirs.add(id + '>' + to);
        if (l.label) e.labels.add(l.label);
      });
    });
    return [...edges.values()].map(e => ({ source: e.source, target: e.target, label: [...e.labels].join(', '), both: e.dirs.size > 1 }));
  }

  function renderMini() {
    const n = cur();
    if (!n || !miniGraph) return;
    let frontier = [n.id];
    const seen = new Set(frontier);
    for (let d = 0; d < state.depth; d++) {
      const next = [];
      frontier.forEach(id => (idx.adj.get(id) || []).forEach(nb => { if (!seen.has(nb)) { seen.add(nb); next.push(nb); } }));
      frontier = next;
    }
    miniGraph.setData([...seen].map(graphNode), graphEdges(seen), { focus: n.id });
    document.querySelectorAll('[data-depth]').forEach(b => b.classList.toggle('on', +b.dataset.depth === state.depth));
  }

  function renderGraph() {
    if (!bigGraph) {
      bigGraph = Graph.create(el.stage, {
        onSelect: node => selectNode(node),
        onOpen: node => node.ghost ? followLink(node.title) : openNote(node.id),
        onBackground: () => selectNode(null)
      });
    }
    const F = state.gf;
    const ids = new Set(all().filter(n => F.types.has(n.type)).map(n => n.id));
    if (F.ghosts) [...ids].forEach(id => (idx.adj.get(id) || []).forEach(nb => { if (nb.startsWith('ghost:')) ids.add(nb); }));
    let edges = graphEdges(ids);
    if (!F.orphans) {
      const linked = new Set();
      edges.forEach(e => { linked.add(e.source); linked.add(e.target); });
      [...ids].forEach(id => { if (!linked.has(id)) ids.delete(id); });
      edges = graphEdges(ids);
    }
    bigGraph.setData([...ids].map(graphNode), edges, { focus: state.current });
    const notes = [...ids].filter(id => !id.startsWith('ghost:')).length;
    el.gStats.textContent = notes + (notes === 1 ? ' Notiz' : ' Notizen') + ' · ' + edges.length + (edges.length === 1 ? ' Verbindung' : ' Verbindungen');
    el.gTypes.innerHTML = TYPES.map(t => '<button type="button" class="chip fchip' + (F.types.has(t.id) ? ' on' : '') + '" data-t="' + t.id +
      '" data-ftype="' + t.id + '" aria-pressed="' + F.types.has(t.id) + '"><span class="dot"></span>' + t.plural + '</button>').join('');
    el.gGhosts.classList.toggle('on', F.ghosts);
    el.gOrphans.classList.toggle('on', F.orphans);
    el.gGhosts.setAttribute('aria-pressed', String(F.ghosts));
    el.gOrphans.setAttribute('aria-pressed', String(F.orphans));
    if (state.selected && !ids.has(state.selected)) selectNode(null);
    else if (state.selected) selectNode(graphNode(state.selected));
    bigGraph.match(F.q);
  }

  function selectNode(node) {
    state.selected = node ? node.id : null;
    if (bigGraph) bigGraph.select(state.selected);
    if (!node) { el.gCard.hidden = true; return; }
    const card = el.gCard;
    card.hidden = false;
    if (node.ghost) {
      card.removeAttribute('data-t');
      card.innerHTML = '<p class="gc-k">Fehlt noch</p><h3>' + esc(node.title) + '</h3><p class="gc-x">Wird verlinkt, ist aber noch nicht angelegt.</p>' +
        '<div class="gc-a"><button class="btn primary sm" data-create="' + esc(node.title) + '">Notiz anlegen</button><button class="btn ghost sm" data-gclose>Schließen</button></div>';
      return;
    }
    const n = state.notes.get(node.id);
    const outN = new Set((idx.out.get(n.id) || []).map(l => l.to || l.target)).size;
    const inN = new Set((idx.back.get(n.id) || []).map(b => b.from)).size;
    const first = n.body.split('\n').map(MD.plain).find(l => l && !MD.FIELD.test(l)) || 'Noch kein Text.';
    card.dataset.t = n.type;
    card.innerHTML = '<p class="gc-k"><span class="dot"></span>' + TYPE[n.type].label + '</p><h3>' + esc(n.title) + '</h3>' +
      '<p class="gc-x">' + esc(first.length > 160 ? first.slice(0, 159) + '…' : first) + '</p>' +
      '<p class="gc-n">' + outN + ' ausgehend · ' + inN + ' eingehend</p>' +
      '<div class="gc-a"><button class="btn primary sm" data-open="' + n.id + '">Öffnen</button><button class="btn ghost sm" data-gclose>Schließen</button></div>';
  }

  /* ---------- Karten ---------- */

  function renderBoard() {
    el.board.innerHTML = TYPES.map(t => {
      const ns = all().filter(n => n.type === t.id).sort(byTitle);
      return '<section class="col" data-t="' + t.id + '" data-col="' + t.id + '"><header class="col-h"><span class="dot"></span><h3>' + t.plural +
        '</h3><span class="count">' + ns.length + '</span><button class="icon-btn sm" data-new="' + t.id + '" title="' + t.neu + '" aria-label="' + t.neu +
        '"><svg viewBox="0 0 20 20"><path d="M10 4v12M4 10h12"/></svg></button></header><div class="col-b">' +
        (ns.map(n => {
          const first = n.body.split('\n').map(MD.plain).find(l => l && !MD.FIELD.test(l)) || '';
          const d = degree(n.id);
          return '<article class="card" draggable="true" tabindex="0" data-card="' + n.id + '"><h4>' + esc(n.title) + '</h4>' +
            (first ? '<p>' + esc(first.length > 120 ? first.slice(0, 119) + '…' : first) + '</p>' : '') +
            '<footer>' + d + (d === 1 ? ' Verknüpfung' : ' Verknüpfungen') + '</footer></article>';
        }).join('') || '<p class="col-empty">Noch leer. Karten hierher ziehen oder mit + anlegen.</p>') + '</div></section>';
    }).join('');
  }

  /* ---------- Schnellsuche ---------- */

  let swItems = [], swOn = 0;
  function openSwitcher() {
    el.switcher.hidden = false;
    el.swIn.value = '';
    renderSwitcher();
    el.swIn.focus();
  }
  function closeModal(m) { m.hidden = true; }
  function renderSwitcher() {
    const q = el.swIn.value.trim().toLowerCase();
    const score = n => {
      const t = n.title.toLowerCase();
      if (!q) return 1;
      if (t.startsWith(q)) return 3;
      if (t.includes(q) || n.aliases.some(a => a.toLowerCase().includes(q))) return 2;
      return 0;
    };
    swItems = all().map(n => ({ n, s: score(n) })).filter(x => x.s > 0)
      .sort((a, b) => b.s - a.s || b.n.updated - a.n.updated).slice(0, 30).map(x => ({ id: x.n.id, n: x.n }));
    if (q && !all().some(n => n.title.toLowerCase() === q)) swItems.push({ create: el.swIn.value.trim() });
    swOn = 0;
    el.swList.innerHTML = swItems.map((it, i) => '<li class="sw-item' + (i === 0 ? ' on' : '') + '" data-i="' + i + '" role="option">' +
      (it.create ? '<span class="sw-new">+</span><span>„' + esc(it.create) + '“ anlegen</span>'
        : '<span class="dot" data-t="' + it.n.type + '"></span><span class="sw-t">' + esc(it.n.title) + '</span><span class="sw-k">' + TYPE[it.n.type].label + '</span>') +
      '</li>').join('') || '<li class="sw-none">Noch keine Notizen.</li>';
  }
  function moveSw(d) {
    if (!swItems.length) return;
    swOn = (swOn + d + swItems.length) % swItems.length;
    el.swList.querySelectorAll('.sw-item').forEach((li, i) => li.classList.toggle('on', i === swOn));
    const on = el.swList.querySelector('.sw-item.on');
    if (on) on.scrollIntoView({ block: 'nearest' });
  }
  function pickSw(i) {
    const it = swItems[i];
    if (!it) return;
    closeModal(el.switcher);
    if (it.create) createNote({ title: it.create, focusTitle: false });
    else openNote(it.id);
    if (it.create) { el.editor.focus(); }
  }

  /* ---------- Autovervollständigung für [[ ---------- */

  let acItems = [], acOn = 0, acStart = -1;
  function caretXY(ta, pos) {
    const div = document.createElement('div');
    const cs = getComputedStyle(ta);
    ['boxSizing', 'width', 'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft', 'borderTopWidth', 'borderRightWidth',
      'borderBottomWidth', 'borderLeftWidth', 'fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'letterSpacing', 'lineHeight',
      'textTransform', 'wordSpacing', 'textIndent', 'tabSize'].forEach(p => { div.style[p] = cs[p]; });
    Object.assign(div.style, { position: 'absolute', visibility: 'hidden', whiteSpace: 'pre-wrap', overflowWrap: 'break-word', top: '0', left: '-9999px' });
    div.textContent = ta.value.slice(0, pos);
    const span = document.createElement('span');
    span.textContent = ta.value.slice(pos) || '.';
    div.appendChild(span);
    document.body.appendChild(div);
    const r = { x: span.offsetLeft, y: span.offsetTop, lh: parseFloat(cs.lineHeight) || 28 };
    div.remove();
    return r;
  }
  function checkAC() {
    const pos = el.editor.selectionStart;
    if (pos !== el.editor.selectionEnd) return hideAC();
    const before = el.editor.value.slice(0, pos);
    const m = before.match(/\[\[([^\[\]\n|#]*)$/);
    if (!m) return hideAC();
    acStart = pos - m[1].length;
    const q = m[1].trim().toLowerCase();
    acItems = all().filter(n => n.id !== state.current && (!q || n.title.toLowerCase().includes(q) || n.aliases.some(a => a.toLowerCase().includes(q))))
      .sort((a, b) => (b.title.toLowerCase().startsWith(q) - a.title.toLowerCase().startsWith(q)) || byTitle(a, b))
      .slice(0, 8).map(n => ({ title: n.title, n }));
    if (q && !resolve(q)) acItems.push({ title: m[1].trim(), create: true });
    if (!acItems.length) return hideAC();
    acOn = 0;
    el.ac.innerHTML = acItems.map((it, i) => '<li class="' + (i === 0 ? 'on' : '') + '" data-i="' + i + '" role="option">' +
      (it.create ? '<span class="sw-new">+</span><span>„' + esc(it.title) + '“ verlinken</span>'
        : '<span class="dot" data-t="' + it.n.type + '"></span><span class="sw-t">' + esc(it.title) + '</span><span class="sw-k">' + TYPE[it.n.type].label + '</span>') + '</li>').join('');
    el.ac.hidden = false;
    const c = caretXY(el.editor, pos);
    const r = el.editor.getBoundingClientRect();
    const w = el.ac.offsetWidth, h = el.ac.offsetHeight;
    let left = Math.min(r.left + c.x, innerWidth - w - 12);
    let top = r.top + c.y + c.lh - 2;
    if (top + h > innerHeight - 12) top = r.top + c.y - h - 6;
    el.ac.style.left = Math.max(12, left) + 'px';
    el.ac.style.top = Math.max(12, top) + 'px';
  }
  function hideAC() { el.ac.hidden = true; acItems = []; }
  function pickAC(i) {
    const it = acItems[i];
    if (!it) return;
    const ta = el.editor;
    const end = ta.selectionStart;
    const after = ta.value.slice(end, end + 2) === ']]';
    ta.focus();
    ta.setSelectionRange(acStart, end);
    const text = it.title + (after ? '' : ']]');
    let ok = false;
    try { ok = document.execCommand('insertText', false, text); } catch (e) { ok = false; }
    if (!ok) ta.setRangeText(text, acStart, end, 'end');
    const caret = acStart + it.title.length + 2;
    ta.setSelectionRange(caret, caret);
    hideAC();
    ta.dispatchEvent(new Event('input'));
  }

  function linkAtCaret() {
    const ta = el.editor, pos = ta.selectionStart, v = ta.value;
    const open = v.lastIndexOf('[[', pos), close = v.indexOf(']]', pos);
    if (open < 0 || close < 0) return null;
    const inner = v.slice(open + 2, close);
    if (/[\[\]\n]/.test(inner) || v.lastIndexOf(']]', pos - 1) > open) return null;
    return inner.split('|')[0].split('#')[0].trim() || null;
  }

  /* ---------- Import & Export ---------- */

  function frontmatter(text) {
    const m = text.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
    if (!m) return { meta: {}, body: text };
    const meta = {};
    let key = null;
    m[1].split(/\r?\n/).forEach(line => {
      const kv = line.match(/^([A-Za-zÄÖÜäöüß_-]+):\s*(.*)$/);
      const item = line.match(/^\s*-\s+(.*)$/);
      if (kv) {
        key = kv[1].toLowerCase();
        const v = kv[2].trim();
        if (/^\[.*\]$/.test(v)) meta[key] = v.slice(1, -1).split(',').map(s => s.trim().replace(/^["']|["']$/g, '')).filter(Boolean);
        else meta[key] = v ? v.replace(/^["']|["']$/g, '') : [];
      } else if (item && key) {
        if (!Array.isArray(meta[key])) meta[key] = [];
        meta[key].push(item[1].trim().replace(/^["']|["']$/g, ''));
      }
    });
    return { meta, body: text.slice(m[0].length) };
  }

  function typeFrom(value) {
    const v = String(value || '').toLowerCase().trim();
    if (!v) return null;
    const t = TYPES.find(t => t.id === v || t.label.toLowerCase() === v || t.plural.toLowerCase() === v);
    if (t) return t.id;
    for (const [re, id] of LABEL_TYPE) if (re.test(v)) return id;
    if (/^(charakter|personen|figuren)/.test(v)) return 'figur';
    return null;
  }

  async function importFiles(files) {
    const entries = [];
    for (const f of files) {
      try {
        if (/\.zip$/i.test(f.name)) entries.push(...await Zip.read(await f.arrayBuffer()));
        else if (/\.(md|markdown|txt)$/i.test(f.name)) entries.push({ name: f.webkitRelativePath || f.name, text: await f.text() });
      } catch (e) { toast('„' + f.name + '“ konnte nicht gelesen werden: ' + (e.message || 'unbekannter Fehler')); }
    }
    let added = 0, skipped = 0, firstId = null;
    entries.forEach(({ name, text }) => {
      const parts = name.split('/');
      const title = parts.pop().replace(/\.(md|markdown|txt)$/i, '').trim();
      const { meta, body } = frontmatter(text.replace(/^﻿/, ''));
      const existing = resolve(title) && state.notes.get(resolve(title));
      if (existing && existing.title.toLowerCase() === title.toLowerCase() && existing.body.trim() === body.trim()) { skipped++; return; }
      const folderType = parts.map(typeFrom).find(Boolean);
      const tagType = MD.parseTags(body).map(typeFrom).find(Boolean);
      const aliases = [].concat(meta.aliases || meta.alias || []).map(String);
      const n = createNote({ title, body: body.replace(/^\n+/, ''), aliases, type: typeFrom(meta.typ || meta.type || meta.kategorie) || folderType || tagType || 'notiz' }, { open: false, delay: 0 });
      firstId = firstId || n.id;
      added++;
    });
    reindex();
    if (firstId) openNote(firstId); else refresh();
    toast(added ? added + (added === 1 ? ' Notiz' : ' Notizen') + ' importiert' + (skipped ? ', ' + skipped + ' schon vorhanden' : '')
      : (skipped ? 'Alle Notizen waren schon vorhanden.' : 'Keine Markdown-Dateien gefunden.'));
  }

  function safeName(s) { return s.replace(/[\\/:*?"<>|]/g, '-').replace(/^\.+/, '').slice(0, 120) || 'Unbenannt'; }

  async function exportVault() {
    if (!state.notes.size) { toast('Es gibt noch nichts zu exportieren.'); return; }
    const files = all().sort(byTitle).map(n => {
      const fm = ['---', 'typ: ' + TYPE[n.type].label];
      if (n.aliases.length) { fm.push('aliases:'); n.aliases.forEach(a => fm.push('  - ' + a)); }
      fm.push('erstellt: ' + new Date(n.created).toISOString().slice(0, 10), '---', '');
      return { name: 'Autor/' + TYPE[n.type].plural.replace(/ & /g, ' und ') + '/' + safeName(n.title) + '.md', text: fm.join('\n') + n.body + '\n' };
    });
    const blob = Zip.write(files);
    const filename = 'autor-notizen-' + new Date().toISOString().slice(0, 10) + '.zip';
    const c = window.claude;
    if (c && typeof c.use === 'function') {
      try {
        const dl = await c.use('downloads');
        if (dl) {
          try { await dl.save({ filename, data: blob }); } catch (e) { if (e && e.code !== 'declined') toast('Export nicht möglich: ' + (e.message || e.code)); }
          return;
        }
      } catch (e) { /* weiter mit normalem Download */ }
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }

  function loadSample() {
    let firstId = null;
    window.AutorSample.forEach(s => {
      const n = createNote(s, { open: false, delay: 0 });
      firstId = firstId || n.id;
    });
    reindex();
    state.mode = 'read';
    setView('note');
    openNote(firstId);
    toast('Beispielprojekt geladen. Probier den Graph aus.');
  }

  /* ---------- Rückmeldungen ---------- */

  function toast(msg, action, fn) {
    clearTimeout(toastTimer);
    el.toast.innerHTML = '<span>' + esc(msg) + '</span>' + (action ? '<button type="button">' + esc(action) + '</button>' : '');
    el.toast.hidden = false;
    const b = el.toast.querySelector('button');
    if (b) b.onclick = () => { el.toast.hidden = true; fn(); };
    toastTimer = setTimeout(() => { el.toast.hidden = true; }, action ? 7000 : 3500);
  }

  function renderStore() {
    const k = adapter && adapter.kind;
    el.store.classList.toggle('warn', k === 'memory');
    el.storeText.textContent = k === 'db' ? 'Privat in deinem Konto gespeichert'
      : k === 'local' ? 'In diesem Browser gespeichert' : 'Speichern nicht möglich, bitte exportieren';
  }

  function onSaveState(s, err) {
    if (s === 'error') {
      if (adapter.kind === 'db' && err && err.code === 'invalid_argument' && !/256|size|groß/i.test(err.message || '')) {
        adapter = Store.localAdapter(all);
        adapter.saveAll().catch(() => {});
        renderStore();
        toast('Keine Schreibrechte im Konto. Notizen werden jetzt in diesem Browser gespeichert.');
      } else {
        el.saved.textContent = 'Nicht gespeichert';
        el.saved.classList.add('err');
        toast('Speichern fehlgeschlagen: ' + ((err && err.message) || 'unbekannter Fehler'));
      }
      return;
    }
    el.saved.classList.remove('err');
    el.saved.textContent = s === 'saving' ? 'Speichert …' : 'Gespeichert';
  }

  /* ---------- Ereignisse ---------- */

  const ICON = {
    read: '<svg viewBox="0 0 20 20"><path d="M2 10s3-6 8-6 8 6 8 6-3 6-8 6-8-6-8-6z"/><circle cx="10" cy="10" r="2.5"/></svg>',
    edit: '<svg viewBox="0 0 20 20"><path d="M13.5 3.5l3 3L7 16H4v-3z"/></svg>'
  };

  function onClick(e) {
    const t = e.target;
    const c = s => t.closest(s);
    let x;
    if ((x = c('[data-open]'))) { e.preventDefault(); openNote(x.dataset.open); return; }
    if ((x = c('[data-create]'))) { e.preventDefault(); followLink(x.dataset.create); return; }
    if ((x = c('[data-new]'))) { createNote({ type: x.dataset.new }); return; }
    if ((x = c('[data-toggle]'))) {
      const id = x.dataset.toggle;
      if (state.collapsed.has(id)) state.collapsed.delete(id); else state.collapsed.add(id);
      renderTree(); saveUI(); return;
    }
    if ((x = c('.wl'))) { e.preventDefault(); followLink(x.dataset.target); return; }
    if ((x = c('.tag[data-tag]'))) { el.filter.value = '#' + x.dataset.tag; state.filter = el.filter.value; renderTree(); openSide(); return; }
    if ((x = c('[data-linkit]'))) { const [id, i, l] = x.dataset.linkit.split(':'); linkMention(id, +i, +l); return; }
    if ((x = c('[data-linkall]'))) { linkAll(x.dataset.linkall); return; }
    if ((x = c('[data-type]'))) { const n = cur(); if (n && n.type !== x.dataset.type) { touch(n, { type: x.dataset.type }, 0); refresh(); } return; }
    if ((x = c('[data-ftype]'))) { const f = state.gf.types, id = x.dataset.ftype; if (f.has(id)) f.delete(id); else f.add(id); renderGraph(); return; }
    if ((x = c('[data-depth]'))) { state.depth = +x.dataset.depth; saveUI(); renderMini(); return; }
    if ((x = c('[data-gclose]'))) { selectNode(null); return; }
    if ((x = c('[data-card]')) && !x.classList.contains('dragging')) { openNote(x.dataset.card); return; }
    if ((x = c('#viewSeg button'))) { setView(x.dataset.view); return; }
  }

  function bind() {
    document.addEventListener('click', onClick);

    $('#newNote').onclick = () => createNote({});
    $('#sideOpen').onclick = openSide;
    $('#sideClose').onclick = closeSide;
    el.scrim.onclick = closeSide;
    $('#openSwitcher').onclick = openSwitcher;
    $('#barSearch').onclick = openSwitcher;
    $('#helpBtn').onclick = () => { el.help.hidden = false; };
    $('#helpBtn2').onclick = () => { closeSide(); el.help.hidden = false; };
    $('#emptyNew').onclick = () => createNote({});
    $('#emptySample').onclick = loadSample;
    $('#emptyImport').onclick = () => el.importFile.click();
    $('#importBtn').onclick = () => el.importFile.click();
    $('#exportBtn').onclick = exportVault;
    el.importFile.onchange = () => { const f = [...el.importFile.files]; el.importFile.value = ''; if (f.length) importFiles(f); };
    document.querySelectorAll('.modal').forEach(m => m.addEventListener('click', e => { if (e.target === m || e.target.closest('[data-close]')) closeModal(m); }));
    document.querySelectorAll('.mod').forEach(k => { k.textContent = MOD; });

    el.filter.addEventListener('input', () => { state.filter = el.filter.value; renderTree(); });

    // Titel
    el.title.addEventListener('keydown', e => {
      if (e.key === 'Enter' || e.key === 'ArrowDown') { e.preventDefault(); el.title.blur(); if (state.mode === 'edit') el.editor.focus(); }
      if (e.key === 'Escape') { const n = cur(); if (n) el.title.value = n.title; el.title.blur(); }
    });
    el.title.addEventListener('blur', () => { const n = cur(); if (n) renameNote(n, el.title.value); });

    // Aliasse
    el.aliases.addEventListener('change', () => {
      const n = cur();
      if (!n) return;
      const list = [...new Set(el.aliases.value.split(',').map(s => s.replace(/[\[\]|#]/g, '').trim()).filter(Boolean))];
      touch(n, { aliases: list }, 0);
      el.aliases.value = list.join(', ');
      reindex(); refresh();
    });

    // Editor
    el.editor.addEventListener('input', () => {
      const n = cur();
      if (!n) return;
      n.body = el.editor.value;
      n.updated = Date.now();
      persist(n);
      autosize();
      checkAC();
      reindexSoon();
    });
    el.editor.addEventListener('keydown', e => {
      if (!el.ac.hidden) {
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault();
          acOn = (acOn + (e.key === 'ArrowDown' ? 1 : -1) + acItems.length) % acItems.length;
          el.ac.querySelectorAll('li').forEach((li, i) => li.classList.toggle('on', i === acOn));
          return;
        }
        if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); pickAC(acOn); return; }
        if (e.key === 'Escape') { e.preventDefault(); hideAC(); return; }
      }
    });
    el.editor.addEventListener('click', e => {
      checkAC();
      if (e.metaKey || e.ctrlKey) { const t = linkAtCaret(); if (t) { e.preventDefault(); followLink(t); } }
    });
    el.editor.addEventListener('blur', () => setTimeout(hideAC, 150));
    el.ac.addEventListener('mousedown', e => { const li = e.target.closest('li[data-i]'); if (li) { e.preventDefault(); pickAC(+li.dataset.i); } });

    el.reader.addEventListener('change', e => {
      const cb = e.target.closest('input[type=checkbox][data-line]');
      if (cb) toggleTask(+cb.dataset.line, cb.checked);
    });

    el.modeBtn.onclick = toggleMode;
    el.delBtn.onclick = () => {
      const n = cur();
      if (!n) return;
      el.delConfirm.querySelector('b').textContent = '„' + n.title + '“';
      el.delConfirm.hidden = !el.delConfirm.hidden;
    };
    $('#delYes').onclick = () => { const n = cur(); el.delConfirm.hidden = true; if (n) deleteNote(n); };
    $('#delNo').onclick = () => { el.delConfirm.hidden = true; };

    // Graph-Werkzeuge
    el.gGhosts.onclick = () => { state.gf.ghosts = !state.gf.ghosts; renderGraph(); };
    el.gOrphans.onclick = () => { state.gf.orphans = !state.gf.orphans; renderGraph(); };
    el.gSearch.addEventListener('input', () => { state.gf.q = el.gSearch.value; if (bigGraph) bigGraph.match(state.gf.q); });
    el.gSearch.addEventListener('keydown', e => {
      if (e.key !== 'Enter' || !bigGraph) return;
      const hit = bigGraph.match(state.gf.q)[0];
      if (hit) selectNode(hit);
    });
    $('#gFit').onclick = () => bigGraph && bigGraph.fit();
    $('#gIn').onclick = () => bigGraph && bigGraph.zoomBy(1.3);
    $('#gOut').onclick = () => bigGraph && bigGraph.zoomBy(1 / 1.3);
    $('#miniFit').onclick = () => { state.view = 'graph'; selectNode(null); setView('graph'); };

    // Karten ziehen
    el.board.addEventListener('dragstart', e => {
      const card = e.target.closest('[data-card]');
      if (!card) return;
      card.classList.add('dragging');
      e.dataTransfer.setData('text/plain', card.dataset.card);
      e.dataTransfer.effectAllowed = 'move';
    });
    el.board.addEventListener('dragend', e => { const card = e.target.closest('[data-card]'); if (card) setTimeout(() => card.classList.remove('dragging'), 0); });
    el.board.addEventListener('dragover', e => {
      const col = e.target.closest('[data-col]');
      if (!col) return;
      e.preventDefault();
      el.board.querySelectorAll('.col.drop').forEach(c => { if (c !== col) c.classList.remove('drop'); });
      col.classList.add('drop');
    });
    el.board.addEventListener('dragleave', e => { const col = e.target.closest('[data-col]'); if (col && !col.contains(e.relatedTarget)) col.classList.remove('drop'); });
    el.board.addEventListener('drop', e => {
      const col = e.target.closest('[data-col]');
      if (!col) return;
      e.preventDefault();
      const n = state.notes.get(e.dataTransfer.getData('text/plain'));
      if (n && n.type !== col.dataset.col) { touch(n, { type: col.dataset.col }, 0); toast('„' + n.title + '“ ist jetzt ' + TYPE[n.type].label); }
      renderBoard(); renderTree();
    });
    el.board.addEventListener('keydown', e => { const card = e.target.closest('[data-card]'); if (card && e.key === 'Enter') openNote(card.dataset.card); });

    // Schnellsuche
    el.swIn.addEventListener('input', renderSwitcher);
    el.swIn.addEventListener('keydown', e => {
      if (e.key === 'ArrowDown') { e.preventDefault(); moveSw(1); }
      if (e.key === 'ArrowUp') { e.preventDefault(); moveSw(-1); }
      if (e.key === 'Enter') { e.preventDefault(); pickSw(swOn); }
    });
    el.swList.addEventListener('click', e => { const li = e.target.closest('[data-i]'); if (li) pickSw(+li.dataset.i); });

    // Tastenkürzel
    document.addEventListener('keydown', e => {
      const mod = e.metaKey || e.ctrlKey;
      if (e.key === 'Escape') {
        if (!el.switcher.hidden) closeModal(el.switcher);
        else if (!el.help.hidden) closeModal(el.help);
        else if (el.app.classList.contains('side-open')) closeSide();
        else if (state.selected) selectNode(null);
        return;
      }
      if (!mod || e.altKey) return;
      const k = e.key.toLowerCase();
      if (k === 'o' || k === 'k') { e.preventDefault(); openSwitcher(); }
      else if (k === 'e' && state.notes.size) { e.preventDefault(); toggleMode(); }
      else if (k === 'g' && state.notes.size) { e.preventDefault(); setView(state.view === 'graph' ? 'note' : 'graph'); }
    });

    const flush = () => { if (saver) saver.flushAll(); };
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush(); });
    window.addEventListener('pagehide', flush);
    window.addEventListener('resize', () => { if (state.view === 'note' && state.mode === 'edit') autosize(); });
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => {
      if (bigGraph) bigGraph.remeasure();
      if (miniGraph) miniGraph.remeasure();
      renderDemo();
      autosize();
    });
  }

  function toggleMode() {
    if (!cur()) return;
    if (document.activeElement === el.title) renameNote(cur(), el.title.value);
    state.mode = state.mode === 'read' ? 'edit' : 'read';
    if (state.view !== 'note') setView('note'); else renderNote();
    saveUI();
    if (state.mode === 'edit') el.editor.focus();
  }

  function renderDemo() {
    const svg = document.getElementById('demo');
    if (!svg) return;
    Graph.drawStatic(svg, [
      { id: 'a', title: 'Lena Brandt', sub: 'Figur', type: 'figur', x: 100, y: 128 },
      { id: 'b', title: 'Altes Fährhaus', sub: 'Ort', type: 'ort', x: 330, y: 36 },
      { id: 'c', title: 'Der Brief im Kamin', sub: 'Szene', type: 'szene', x: 330, y: 214 },
      { id: 'd', title: 'Schuld und Schweigen', sub: 'Thema', type: 'thema', x: 548, y: 128 }
    ], [['c', 'a', 'Figur'], ['c', 'b', 'Ort'], ['a', 'b', 'Wohnt in'], ['c', 'd', 'Thema']]);
  }

  /* ---------- Start ---------- */

  async function boot() {
    bind();
    renderDemo();
    miniGraph = Graph.create(el.mini, { compact: true, onOpen: node => node.ghost ? followLink(node.title) : openNote(node.id) });
    adapter = await Store.init(all);
    saver = Store.saver(() => adapter, onSaveState);
    let notes = [];
    try { notes = await adapter.load(); } catch (e) { toast('Notizen konnten nicht geladen werden.'); }
    notes.forEach(n => { const m = normalize(n); state.notes.set(m.id, m); });
    renderStore();
    reindex();
    renderTree();
    const start = state.notes.has(ui.current) ? ui.current : (all().sort((a, b) => b.updated - a.updated)[0] || {}).id;
    state.current = start || null;
    setView(['note', 'graph', 'cards'].includes(state.view) ? state.view : 'note');
    el.saved.textContent = state.notes.size ? 'Gespeichert' : '';
  }

  boot();
})();
