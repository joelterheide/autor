/* Verknüpfungs-Graph im Stil einer Begriffslandkarte: beschriftete,
   farbige Kästen und dünne Pfeile. Kraftlayout über d3-force. */
(function () {
  'use strict';

  const FONT = 'Inter, system-ui, -apple-system, "Segoe UI", sans-serif';
  const ctx2d = document.createElement('canvas').getContext('2d');
  const textW = (t, font) => { ctx2d.font = font; return ctx2d.measureText(t).width; };
  const trunc = (t, n) => (t.length > n ? t.slice(0, n - 1).trimEnd() + '…' : t);
  const reduced = () => window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Rechteck-Kollision, damit sich Kästen nicht überlappen
  function boxForce(pad) {
    let ns = [];
    function force() {
      for (let i = 0; i < ns.length; i++) {
        const a = ns[i];
        for (let j = i + 1; j < ns.length; j++) {
          const b = ns[j];
          const dx = (b.x + b.vx) - (a.x + a.vx);
          const dy = (b.y + b.vy) - (a.y + a.vy);
          const ox = (a.w + b.w) / 2 + pad - Math.abs(dx);
          if (ox <= 0) continue;
          const oy = (a.h + b.h) / 2 + pad - Math.abs(dy);
          if (oy <= 0) continue;
          if (ox * (a.h + b.h) < oy * (a.w + b.w)) {
            const s = (dx < 0 ? -1 : 1) * ox * 0.25; a.vx -= s; b.vx += s;
          } else {
            const s = (dy < 0 ? -1 : 1) * oy * 0.25; a.vy -= s; b.vy += s;
          }
        }
      }
    }
    force.initialize = n => { ns = n; };
    return force;
  }

  function clip(n, tx, ty) {
    const dx = tx - n.x, dy = ty - n.y;
    if (!dx && !dy) return [n.x, n.y];
    const s = Math.min(dx ? (n.w / 2 + 4) / Math.abs(dx) : Infinity, dy ? (n.h / 2 + 4) / Math.abs(dy) : Infinity);
    return s >= 1 ? [tx, ty] : [n.x + dx * s, n.y + dy * s];
  }

  function arrow(x, y, a) {
    const L = 7, sp = 0.45;
    return 'M' + (x - L * Math.cos(a - sp)) + ',' + (y - L * Math.sin(a - sp)) + 'L' + x + ',' + y +
      'L' + (x - L * Math.cos(a + sp)) + ',' + (y - L * Math.sin(a + sp));
  }

  function create(container, options) {
    const opt = Object.assign({ compact: false, onOpen() {}, onSelect: null, onBackground() {} }, options || {});
    const d3 = window.d3;
    if (!d3) {
      const p = document.createElement('p');
      p.className = 'graph-missing';
      p.textContent = 'Der Graph konnte nicht geladen werden (vendor/d3.v7.8.5.min.js fehlt).';
      container.appendChild(p);
      const noop = () => {};
      return { setData: noop, fit: noop, select: noop, match: noop, remeasure: noop, zoomBy: noop, counts: () => [0, 0] };
    }

    const svg = d3.select(container).append('svg').attr('class', 'graph' + (opt.compact ? ' compact' : ''))
      .attr('role', 'img').attr('aria-label', 'Graph der Verknüpfungen');
    const root = svg.append('g');
    const gE = root.append('g');
    const gL = root.append('g');
    const gN = root.append('g');

    let W = container.clientWidth, H = container.clientHeight;
    let nodes = [], edges = [], byId = new Map(), adj = new Map();
    let sig = '', focusId = null, selId = null, hoverId = null, matchQ = '', needFit = true;
    const pos = new Map();

    const zoom = d3.zoom().scaleExtent([0.15, 3]).on('zoom', e => {
      root.attr('transform', e.transform);
      svg.classed('near', e.transform.k >= 1.05);
    });
    svg.call(zoom).on('dblclick.zoom', null);
    svg.on('click', e => { if (e.target === svg.node()) opt.onBackground(); });

    const linkF = d3.forceLink().id(d => d.id)
      .distance(l => opt.compact ? 46 + (l.source.w + l.target.w) / 3 : 70 + (l.source.w + l.target.w) / 3.5)
      .strength(opt.compact ? 0.35 : 0.5);
    const sim = d3.forceSimulation()
      .alphaDecay(0.035).velocityDecay(0.45)
      .force('link', linkF)
      .force('charge', d3.forceManyBody().strength(opt.compact ? -300 : -1000).distanceMax(1000))
      .force('x', d3.forceX(0).strength(opt.compact ? 0.08 : 0.025))
      .force('y', d3.forceY(0).strength(opt.compact ? 0.13 : 0.045))
      .force('box', boxForce(opt.compact ? 12 : 22))
      .on('tick', ticked)
      .stop();

    const drag = d3.drag().clickDistance(5)
      .on('start', (e, d) => { if (!e.active) sim.alphaTarget(0.25).restart(); d.fx = d.x; d.fy = d.y; })
      .on('drag', (e, d) => { d.fx = e.x; d.fy = e.y; })
      .on('end', (e, d) => {
        if (!e.active) sim.alphaTarget(0);
        if (opt.compact && d.id === focusId) return; // Mittelpunkt bleibt, wo er abgelegt wurde
        d.fx = null; d.fy = null;
      });

    const ro = new ResizeObserver(() => {
      const w = container.clientWidth, h = container.clientHeight;
      if (!w || !h) return;
      W = w; H = h;
      if (needFit) fit(false);
    });
    ro.observe(container);

    function measure(n) {
      if (opt.compact) {
        n.label = trunc(n.title, 22);
        n.w = Math.ceil(textW(n.label, '500 13px ' + FONT)) + 22;
        n.h = 30;
        return;
      }
      n.label = trunc(n.title, 30);
      n.w = Math.ceil(Math.max(textW(n.label, '500 13.5px ' + FONT), textW(n.sub, '11.5px ' + FONT))) + 26;
      n.h = 42;
    }

    function setData(newNodes, newEdges, o) {
      o = o || {};
      const prevFocus = focusId;
      focusId = o.focus || null;
      const newSig = newNodes.map(n => n.id).sort().join('|') + '#' +
        newEdges.map(e => e.source + '>' + e.target + ':' + (e.label || '') + (e.both ? '<' : '')).sort().join('|');
      const structural = newSig !== sig;
      sig = newSig;

      if (opt.compact && prevFocus !== focusId) pos.clear();
      else nodes.forEach(n => pos.set(n.id, { x: n.x, y: n.y }));

      nodes = newNodes.map(n => {
        const m = Object.assign({}, n);
        measure(m);
        const p = pos.get(n.id);
        if (p) { m.x = p.x; m.y = p.y; }
        return m;
      });
      byId = new Map(nodes.map(n => [n.id, n]));
      edges = newEdges.filter(e => byId.has(e.source) && byId.has(e.target)).map(e => Object.assign({}, e));
      adj = new Map(nodes.map(n => [n.id, new Set()]));
      edges.forEach(e => { adj.get(e.source).add(e.target); adj.get(e.target).add(e.source); });

      let fresh = 0;
      nodes.forEach(n => {
        if (opt.compact && n.id === focusId) { n.x = n.fx = 0; n.y = n.fy = 0; return; }
        if (n.x != null) return;
        fresh++;
        const nb = [...adj.get(n.id)].map(id => byId.get(id)).find(m => m.x != null);
        const a = Math.random() * Math.PI * 2;
        const r = nb ? 90 : 80 + Math.random() * 160;
        n.x = (nb ? nb.x : 0) + Math.cos(a) * r;
        n.y = (nb ? nb.y : 0) + Math.sin(a) * r;
      });

      if (!opt.compact && W && H) {
        // Layout an die Form der Fläche anpassen (hochkant am Telefon, breit am Laptop)
        const ar = W / H;
        sim.force('x').strength(0.025 * Math.min(3, Math.max(0.6, 1.6 / ar)));
        sim.force('y').strength(0.045 * Math.min(1.5, Math.max(0.35, ar / 1.6)));
      }
      sim.nodes(nodes);
      linkF.links(edges);
      render();

      if (structural && (fresh > nodes.length / 2 || nodes.length < 3)) {
        sim.stop().alpha(1);
        for (let i = 0; i < 300; i++) sim.tick();
        sim.alpha(0.02);
        ticked();
        needFit = true;
        fit(false);
      } else if (structural) {
        ticked();
        sim.alpha(0.5).restart();
      } else {
        ticked();
      }
    }

    function render() {
      gE.selectAll('path').data(edges, d => d.source.id + '>' + d.target.id).join('path').attr('class', 'e');
      gL.selectAll('text').data(edges.filter(e => e.label), d => d.source.id + '>' + d.target.id)
        .join('text').attr('class', 'el').text(d => d.label);
      const sel = gN.selectAll('g.n').data(nodes, d => d.id).join(enter => {
        const g = enter.append('g').attr('class', 'n').attr('tabindex', 0).attr('role', 'button');
        g.append('title');
        g.append('rect').attr('rx', 8).attr('ry', 8);
        g.append('text').attr('class', 't1');
        g.append('text').attr('class', 't2');
        g.call(drag)
          .on('click', (e, d) => { e.stopPropagation(); (opt.onSelect || opt.onOpen)(d); })
          .on('dblclick', (e, d) => { e.stopPropagation(); opt.onOpen(d); })
          .on('keydown', (e, d) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); opt.onOpen(d); } })
          .on('pointerenter', (e, d) => { hoverId = d.id; applyHL(); })
          .on('pointerleave', () => { hoverId = null; applyHL(); })
          .on('focus', (e, d) => { hoverId = d.id; applyHL(); })
          .on('blur', () => { hoverId = null; applyHL(); });
        return g;
      });
      sel.attr('data-t', d => (d.ghost ? 'ghost' : d.type))
        .classed('ghost', d => !!d.ghost)
        .classed('focus', d => d.id === focusId)
        .attr('aria-label', d => d.title + ', ' + d.sub);
      sel.select('title').text(d => d.title);
      sel.select('rect').attr('width', d => d.w).attr('height', d => d.h);
      sel.select('.t1').attr('x', d => d.w / 2).attr('y', opt.compact ? 19.5 : 18.5).text(d => d.label);
      sel.select('.t2').attr('x', d => d.w / 2).attr('y', 33).text(d => d.sub);
      applyHL();
    }

    function ticked() {
      gN.selectAll('g.n').attr('transform', d => 'translate(' + (d.x - d.w / 2) + ',' + (d.y - d.h / 2) + ')');
      gE.selectAll('path').attr('d', d => {
        const s = d.source, t = d.target;
        const [x1, y1] = clip(s, t.x, t.y);
        const [x2, y2] = clip(t, s.x, s.y);
        d.mx = (x1 + x2) / 2; d.my = (y1 + y2) / 2;
        const a = Math.atan2(y2 - y1, x2 - x1);
        return 'M' + x1 + ',' + y1 + 'L' + x2 + ',' + y2 + arrow(x2, y2, a) + (d.both ? arrow(x1, y1, a + Math.PI) : '');
      });
      gL.selectAll('text').attr('x', d => d.mx).attr('y', d => d.my + 4);
    }

    function applyHL() {
      const c = hoverId || selId;
      const on = c && adj.has(c) ? new Set([c, ...adj.get(c)]) : null;
      const touches = d => on && (d.source.id === c || d.target.id === c);
      svg.classed('hl', !!on).classed('searching', !!matchQ && !on);
      gN.selectAll('g.n')
        .classed('on', d => !!on && on.has(d.id))
        .classed('sel', d => d.id === selId)
        .classed('match', d => !!matchQ && d.title.toLowerCase().includes(matchQ));
      gE.selectAll('path').classed('on', touches);
      gL.selectAll('text').classed('on', touches);
    }

    function fit(animate, showAll) {
      if (!W || !H || !nodes.length) { needFit = true; return; }
      needFit = false;
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      nodes.forEach(n => {
        x0 = Math.min(x0, n.x - n.w / 2); x1 = Math.max(x1, n.x + n.w / 2);
        y0 = Math.min(y0, n.y - n.h / 2); y1 = Math.max(y1, n.y + n.h / 2);
      });
      const pad = opt.compact ? 16 : 48;
      let k = Math.max(0.15, Math.min(opt.compact ? 1.05 : 1.25, (W - pad * 2) / (x1 - x0 || 1), (H - pad * 2) / (y1 - y0 || 1)));
      let cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
      if (!opt.compact && !showAll && k < 0.55) {
        // Zu klein zum Lesen: lesbar zoomen und auf die aktuelle Notiz zentrieren
        k = 0.7;
        const f = byId.get(focusId);
        if (f) { cx = f.x; cy = f.y; }
      }
      const t = d3.zoomIdentity.translate(W / 2 - k * cx, H / 2 - k * cy).scale(k);
      if (animate && !reduced()) svg.transition().duration(450).call(zoom.transform, t);
      else svg.call(zoom.transform, t);
    }

    return {
      setData,
      fit: () => fit(true, true),
      select(id) { selId = id; applyHL(); },
      match(q) { matchQ = (q || '').trim().toLowerCase(); applyHL(); return nodes.filter(n => matchQ && n.title.toLowerCase().includes(matchQ)); },
      zoomBy(f) { svg.transition().duration(reduced() ? 0 : 200).call(zoom.scaleBy, f); },
      remeasure() { if (!nodes.length) return; nodes.forEach(measure); render(); ticked(); },
      counts: () => [nodes.filter(n => !n.ghost).length, edges.length]
    };
  }

  // Feste Zeichnung ohne Simulation (z. B. für die Startseite)
  function drawStatic(svg, nodes, edges) {
    const e = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const byId = {};
    nodes.forEach(n => {
      n.w = Math.ceil(Math.max(textW(n.title, '500 13.5px ' + FONT), textW(n.sub, '11.5px ' + FONT))) + 26;
      n.h = 42;
      byId[n.id] = n;
    });
    let h = '';
    edges.forEach(([a, b, label]) => {
      const s = byId[a], t = byId[b];
      const [x1, y1] = clip(s, t.x, t.y);
      const [x2, y2] = clip(t, s.x, s.y);
      h += '<path class="e" d="M' + x1 + ',' + y1 + 'L' + x2 + ',' + y2 + arrow(x2, y2, Math.atan2(y2 - y1, x2 - x1)) + '"/>';
      if (label) h += '<text class="el" x="' + (x1 + x2) / 2 + '" y="' + ((y1 + y2) / 2 + 4) + '">' + e(label) + '</text>';
    });
    nodes.forEach(n => {
      h += '<g class="n" data-t="' + n.type + '" transform="translate(' + (n.x - n.w / 2) + ',' + (n.y - n.h / 2) + ')">' +
        '<rect rx="8" ry="8" width="' + n.w + '" height="' + n.h + '"/>' +
        '<text class="t1" x="' + n.w / 2 + '" y="18.5">' + e(n.title) + '</text>' +
        '<text class="t2" x="' + n.w / 2 + '" y="33">' + e(n.sub) + '</text></g>';
    });
    svg.innerHTML = h;
  }

  window.AutorGraph = { create, drawStatic };
})();
