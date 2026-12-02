/* Markdown-Kern: Links, Tags, Beziehungsfelder und eine kleine, sichere
   Darstellung (alles wird escaped, bevor Formatierung angewendet wird). */
(function () {
  'use strict';

  const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  const esc = s => String(s).replace(/[&<>"']/g, c => ESC[c]);
  const escRe = s => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  // [[Ziel]], [[Ziel#Abschnitt]], [[Ziel|Anzeigetext]]
  const LINK = /\[\[([^\[\]\n|#]+)(#[^\[\]\n|]*)?(?:\|([^\[\]\n]*))?\]\]/g;
  // Beziehung:: Wert   (auch als Listenpunkt)
  const FIELD = /^\s*(?:[-*+]\s+)?([^\n:\[\]#`*]{1,40}?)::\s?(.*)$/;
  const TAG = /(^|[\s(])#([\p{L}\p{N}_][\p{L}\p{N}_\-/]*)/gu;

  // Code durch Leerzeichen ersetzen, damit Positionen erhalten bleiben
  function stripCode(body) {
    return body
      .replace(/```[\s\S]*?(?:```|$)/g, m => m.replace(/[^\n]/g, ' '))
      .replace(/`[^`\n]*`/g, m => ' '.repeat(m.length));
  }

  function parseLinks(body) {
    const out = [];
    stripCode(body).split('\n').forEach((line, i) => {
      const f = line.match(FIELD);
      const label = f && f[2].includes('[[') ? f[1].trim() : '';
      LINK.lastIndex = 0;
      let m;
      while ((m = LINK.exec(line))) {
        out.push({ target: m[1].trim(), alias: (m[3] || '').trim(), label, line: i });
      }
    });
    return out;
  }

  function parseTags(body) {
    const s = new Set();
    const text = stripCode(body).replace(LINK, ' ');
    TAG.lastIndex = 0;
    let m;
    while ((m = TAG.exec(text))) if (!/^\d+$/.test(m[2])) s.add(m[2].toLowerCase());
    return [...s];
  }

  // Text ohne Markdown, z. B. für Kartenvorschauen
  function plain(s) {
    return s
      .replace(LINK, (m, t, h, a) => (a || t).trim())
      .replace(/^\s*(?:[-*+]|\d+[.)])\s+(\[[ xX]\]\s+)?/, '')
      .replace(/^#{1,6}\s+/, '')
      .replace(/[*_~=`>]/g, '')
      .trim();
  }

  // Positionen, an denen Namen im Text stehen, aber noch nicht verlinkt sind
  function findMentions(body, names) {
    const masked = stripCode(body).replace(LINK, m => ' '.repeat(m.length));
    const hits = [];
    const seen = new Set();
    names.forEach(name => {
      if (name.trim().length < 2) return;
      const re = new RegExp('(?<![\\p{L}\\p{N}_])' + escRe(name.trim()) + '(?![\\p{L}\\p{N}_])', 'giu');
      let m;
      while ((m = re.exec(masked))) {
        if (seen.has(m.index)) continue;
        seen.add(m.index);
        hits.push({ index: m.index, length: m[0].length, text: body.substr(m.index, m[0].length) });
      }
    });
    return hits.sort((a, b) => a.index - b.index);
  }

  /* ---------- Darstellung ---------- */

  function inline(text, ctx) {
    return String(text).split(/(`[^`\n]+`)/).map(part =>
      /^`[^`\n]+`$/.test(part) ? '<code>' + esc(part.slice(1, -1)) + '</code>' : inl(part, ctx)
    ).join('');
  }

  function inl(s, ctx) {
    const held = [];
    const hold = h => '\u0000' + (held.push(h) - 1) + '\u0000';
    s = s.replace(LINK, (m, target, head, alias) => {
      const t = target.trim();
      return hold(ctx.link(t, (alias || '').trim() || t));
    });
    s = s.replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g,
      (m, label, url) => hold('<a href="' + esc(url) + '" target="_blank" rel="noopener noreferrer">' + esc(label) + '</a>'));
    s = esc(s)
      .replace(/\*\*(?!\s)(.+?)\*\*/g, '<strong>$1</strong>')
      .replace(/__(?!\s)(.+?)__/g, '<strong>$1</strong>')
      .replace(/(^|[^*\w])\*(?![\s*])(.+?)\*/g, '$1<em>$2</em>')
      .replace(/(^|[^\p{L}\p{N}_])_(?![\s_])(.+?)_(?![\p{L}\p{N}])/gu, '$1<em>$2</em>')
      .replace(/~~(.+?)~~/g, '<del>$1</del>')
      .replace(/==(.+?)==/g, '<mark>$1</mark>');
    TAG.lastIndex = 0;
    s = s.replace(TAG, (m, pre, tag) => /^\d+$/.test(tag) ? m
      : pre + '<button type="button" class="tag" data-tag="' + esc(tag.toLowerCase()) + '">#' + esc(tag) + '</button>');
    return s.replace(/\u0000(\d+)\u0000/g, (m, i) => held[+i]);
  }

  function render(body, ctx) {
    const lines = String(body).split('\n');
    let html = '';
    let i = 0;
    let para = [];
    const flush = () => {
      if (para.length) html += '<p>' + para.map(l => inline(l, ctx)).join('<br>') + '</p>';
      para = [];
    };

    while (i < lines.length) {
      const line = lines[i];
      let m;
      if (/^\s*```/.test(line)) {
        flush();
        const buf = [];
        i++;
        while (i < lines.length && !/^\s*```/.test(lines[i])) buf.push(lines[i++]);
        i++;
        html += '<pre><code>' + esc(buf.join('\n')) + '</code></pre>';
        continue;
      }
      if (!line.trim()) { flush(); i++; continue; }
      if ((m = line.match(/^(#{1,6})\s+(.*)$/))) {
        flush();
        const n = Math.min(m[1].length + 1, 6);
        html += '<h' + n + '>' + inline(m[2], ctx) + '</h' + n + '>';
        i++;
        continue;
      }
      if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) { flush(); html += '<hr>'; i++; continue; }
      if (/^>\s?/.test(line)) {
        flush();
        const buf = [];
        while (i < lines.length && /^>\s?/.test(lines[i])) buf.push(lines[i++].replace(/^>\s?/, ''));
        html += '<blockquote>' + render(buf.join('\n'), Object.assign({}, ctx, { noTasks: true })) + '</blockquote>';
        continue;
      }
      if ((m = line.match(FIELD)) && m[2].trim()) {
        flush();
        html += '<dl class="fields">';
        while (i < lines.length && (m = lines[i].match(FIELD)) && m[2].trim()) {
          html += '<dt>' + esc(m[1].trim()) + '</dt><dd>' + inline(m[2], ctx) + '</dd>';
          i++;
        }
        html += '</dl>';
        continue;
      }
      if (/^\s*([-*+]|\d+[.)])\s+/.test(line)) { flush(); html += list(); continue; }
      para.push(line);
      i++;
    }
    flush();
    return html;

    function list() {
      let out = '';
      const stack = [];
      while (i < lines.length) {
        const m = lines[i].match(/^(\s*)([-*+]|\d+[.)])\s+(.*)$/);
        if (!m) break;
        const ind = m[1].replace(/\t/g, '    ').length;
        const tag = /\d/.test(m[2]) ? 'ol' : 'ul';
        while (stack.length && ind < stack[stack.length - 1].ind) out += '</li></' + stack.pop().tag + '>';
        if (!stack.length || ind > stack[stack.length - 1].ind) {
          out += '<' + tag + '>';
          stack.push({ ind, tag });
        } else out += '</li>';
        const t = m[3].match(/^\[( |x|X)\]\s+(.*)$/);
        if (t) {
          const done = t[1] !== ' ';
          const box = ctx.noTasks ? '<input type="checkbox" disabled' + (done ? ' checked' : '') + '>'
            : '<input type="checkbox" data-line="' + i + '"' + (done ? ' checked' : '') + ' aria-label="Aufgabe erledigt">';
          out += '<li class="task' + (done ? ' done' : '') + '">' + box + '<span>' + inline(t[2], ctx) + '</span>';
        } else out += '<li>' + inline(m[3], ctx);
        i++;
      }
      while (stack.length) out += '</li></' + stack.pop().tag + '>';
      return out;
    }
  }

  window.AutorMD = { esc, escRe, parseLinks, parseTags, plain, findMentions, inline, render, LINK, FIELD };
})();
