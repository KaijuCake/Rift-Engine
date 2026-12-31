/* Home scenes: the illustrated place behind each player's base and hand.

   The legend picks the scene: one of its domains gives the place, the other one the light and weather. PAIR says which, so that
   all six places turn up about equally often (cards list domains in a fixed order, so "the first one" would never show Chaos). Every place is one original
   painting (made in tools/homes/paint, no card art) saved as light layers that this file mixes:
     base  - the scene in its painted colors, relit here with the second domain's palette
     glow  - only the scene's own light: lava, lanterns, glowing mushrooms, the moon
     surge - extra light for a player one point from winning
   Each seat gets two stacked pictures (calm and bright) and a third once it is one point away. Motion is only a change
   of opacity between them plus a small canvas of sparks, so nothing here lays out or repaints the board.

   app.js calls RiftHomes.sync() after every render. Off (or an empty seat list) removes everything and loads nothing. */
const RiftHomes = (() => {
  const DIR = 'img/homes/';
  const SIZE = { wide: [2070, 900], tall: [900, 1395] };
  const PLACES = Object.fromEntries(Object.entries({ fury: 'Chained sword', calm: 'Moonlit tree', mind: 'Star observatory', body: 'Stone fist', chaos: 'Storm docks', order: 'Sun citadel' }).map(([k, name]) => [k, { name, ...SIZE }]));
  const PAIR = { Fury: ['Mind', 'Body', 'Calm'], Calm: ['Mind', 'Body'], Mind: ['Order', 'Chaos', 'Body'], Body: ['Order', 'Chaos'], Chaos: ['Fury', 'Calm'], Order: ['Fury', 'Calm', 'Chaos'] };
  const LIGHT = {
    Fury: { pal: ['#170a1e', '#5a1f3a', '#b23a3c', '#f08a4c', '#ffe0a8'], spark: '#ff8a3c', kind: 'ember' },
    Calm: { pal: ['#071a2a', '#124a52', '#2c8a72', '#8ad8a0', '#f0ffe0'], spark: '#9dffc4', kind: 'leaf' },
    Mind: { pal: ['#0c1238', '#223a86', '#3f7fc8', '#8fd0f0', '#f2fbff'], spark: '#a9d2ff', kind: 'star' },
    Body: { pal: ['#1e1212', '#5a3a1c', '#b8762c', '#f0bc5c', '#fff2c8'], spark: '#ffd08a', kind: 'pollen' },
    Chaos: { pal: ['#130a30', '#42207a', '#8a3cb4', '#dc86d8', '#ffe4f6'], spark: '#cda2ff', kind: 'rain' },
    Order: { pal: ['#1c1a30', '#5a4a58', '#b08a68', '#f0d090', '#fffbe8'], spark: '#ffe9a6', kind: 'gold' },
    none: { pal: null, spark: '#dfeaf0', kind: 'star' },
  };
  const OWN = { fury: { spark: '#ff9a45', kind: 'ember' }, calm: { spark: '#c9ff9a', kind: 'firefly' }, mind: { spark: '#bcd8ff', kind: 'star' }, body: { spark: '#ffe08a', kind: 'pollen' }, chaos: { spark: '#d8b4ff', kind: 'rain' }, order: { spark: '#ffe9a6', kind: 'gold' } };
  const NATIVE = Object.fromEntries(Object.keys(PAIR).map(d => [d.toLowerCase(), d]));
  const seats = new Map(), files = new Map();
  let raf = 0, last = 0, wake = null;

  function pick(doms) {
    const d = (doms || []).filter(x => LIGHT[x]);
    const first = d.length > 1 && d[0] !== d[1] ? (PAIR[d[0]].includes(d[1]) ? d[0] : d[1]) : d[0], second = d.find(x => x !== first) || first;
    return { place: first ? first.toLowerCase() : 'calm', light: second || 'none' };
  }
  function file(name) {
    if (!files.has(name)) files.set(name, new Promise((ok, no) => {
      const im = new Image(); im.decoding = 'async';
      im.onload = () => ok(im); im.onerror = () => { files.delete(name); no(new Error(name)); };
      im.src = DIR + name + '.webp';
    }));
    return files.get(name);
  }
  const rgb = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));
  // the scene in the second domain's light: brightness picks a color from its five-step palette, and part of the drawn color stays
  function relight(im, w, h, light, keep) {
    const c = document.createElement('canvas'); c.width = w; c.height = h; c.className = 'home-lit'; const x = c.getContext('2d'); if (!x) return null;
    x.drawImage(im, 0, 0, w, h); if (!light.pal || keep >= 1) return c;
    let D; try { D = x.getImageData(0, 0, w, h); } catch (e) { return c; } if (!D || !D.data) return c;
    const P = light.pal.map(rgb), L = new Uint8ClampedArray(768), d = D.data, k = 1 - keep;
    for (let i = 0; i < 256; i++) { const t = i / 255 * 4, a = Math.min(3, t | 0), u = t - a; for (let n = 0; n < 3; n++) L[i * 3 + n] = (P[a][n] + (P[a + 1][n] - P[a][n]) * u) * k; }
    for (let i = 0; i < d.length; i += 4) { const l = ((d[i] * 77 + d[i + 1] * 151 + d[i + 2] * 28) >> 8) * 3; d[i] = L[l] + d[i] * keep; d[i + 1] = L[l + 1] + d[i + 1] * keep; d[i + 2] = L[l + 2] + d[i + 2] * keep; }
    x.putImageData(D, 0, 0); return c;
  }
  // one picture from the layers: the relit scene at the given brightness, then its own light
  function paint(cv, L, k) {
    const x = cv.getContext('2d'); if (!x) return false;
    const w = cv.width, h = cv.height, v = Math.round(255 * Math.min(1, k.base));
    x.globalCompositeOperation = 'source-over'; x.globalAlpha = 1; x.drawImage(L.base, 0, 0, w, h);
    if (v < 255) { x.globalCompositeOperation = 'multiply'; x.fillStyle = `rgb(${v},${v},${v})`; x.fillRect(0, 0, w, h); }
    x.globalCompositeOperation = 'screen'; x.globalAlpha = k.glow; x.drawImage(L.glow, 0, 0, w, h);
    x.globalAlpha = 1; x.globalCompositeOperation = 'source-over';
    return true;
  }
  function light(cv, im) { const x = cv.getContext('2d'); x.globalCompositeOperation = 'screen'; x.drawImage(im, 0, 0, cv.width, cv.height); x.globalCompositeOperation = 'source-over'; }
  const el = (tag, cls, to) => { const e = document.createElement(tag); e.className = cls; to.appendChild(e); return e; };
  function make(key) {
    const root = document.createElement('div'); root.className = 'home'; root.setAttribute('aria-hidden', 'true');
    const art = el('div', 'home-art', root), low = el('canvas', 'home-low', art), high = el('canvas', 'home-high', art), top = el('canvas', 'home-top', art);
    const spark = el('canvas', 'home-spark', root); el('div', 'home-shade', root);
    return { key, root, art, low, high, top, spark, sig: '', ready: false, topSig: '', anims: [], ps: [], score: null, near: false, box: [0, 0], burst: 0 };
  }
  async function dress(h) {
    const [bw, bh] = h.box, P = PLACES[h.place]; if (!bw || !bh) return;
    const shape = bw / bh < 1.15 ? 'tall' : 'wide', [aw, ah] = P[shape], scale = Math.max(bw / aw, bh / ah) * Math.min(2, window.devicePixelRatio || 1);
    const q = Math.min(1, [.4, .55, .75, 1].find(v => v >= scale * .92) || 1), w = Math.round(aw * q), ht = Math.round(ah * q);
    const sig = [h.place, h.light, shape, q].join(), pre = h.place + '-' + shape + '-';
    if (sig !== h.sig) {
      h.sig = sig; h.topSig = '';
      try {
        const [base, glow] = await Promise.all([file(pre + 'base'), file(pre + 'glow')]);
        if (h.sig !== sig || !seats.has(h.key)) return;
        const lit = relight(base, w, ht, LIGHT[h.light], h.light === NATIVE[h.place] ? .92 : .62), L = { base: lit, glow }; if (!lit) return;
        for (const c of [h.low, h.high]) { c.width = w; c.height = ht; }
        if (!paint(h.low, L, { base: .74, glow: .9 }) || !paint(h.high, L, { base: 1, glow: 1 })) return;
        h.ready = true; mark(h);
      } catch (e) { if (h.sig === sig) h.sig = ''; return; } // offline or missing file: the plain table stays
    }
    if (h.near && h.ready && h.topSig !== sig) {
      h.topSig = sig;
      try {
        const surge = await file(pre + 'surge');
        if (h.sig !== sig || !seats.has(h.key)) return;
        h.top.width = w; h.top.height = ht;
        h.top.getContext('2d').drawImage(h.high, 0, 0); light(h.top, surge); h.root.classList.add('near'); level(h);
      } catch (e) { h.topSig = ''; }
    }
  }
  const mark = h => { h.root.classList.toggle('ready', h.ready); if (h.frame) h.frame.classList.toggle('homed', h.ready); };
  // how bright the place is: it warms up with every point
  function level(h) {
    const k = h.target ? Math.min(1, h.score / h.target) : 0, base = .16 + .52 * k;
    h.root.style.setProperty('--glow', base.toFixed(3)); h.root.classList.toggle('near', h.near && h.topSig === h.sig);
    h.anims.forEach(a => { try { a.cancel(); } catch (e) {} }); h.anims = [];
    if (!h.moving) return;
    const run = (n, frames, opt) => { try { const a = n.animate(frames, Object.assign({ iterations: Infinity, easing: 'ease-in-out' }, opt)); if (a) h.anims.push(a); } catch (e) {} };
    // firelight wavers, the storm swells, the rest breathes slowly; the picture itself drifts a few pixels
    const f = h.place === 'fury' ? [0, .13, .04, .17, .07, .2, .03, .11, 0] : h.place === 'chaos' ? [0, .05, .02, .18, .06, .1, 0] : [0, .1, .16, .08, 0];
    run(h.high, f.map(v => ({ opacity: Math.min(1, base + v) })), { duration: h.place === 'fury' ? 3400 : 9000 });
    run(h.top, [.58, .84, .66, .8, .58].map(o => ({ opacity: o })), { duration: h.place === 'fury' ? 2600 : 5200 });
    run(h.art, [{ transform: 'scale(1.035) translate(-.7%,.3%)' }, { transform: 'scale(1.035) translate(.7%,-.5%)' }], { duration: 26000, direction: 'alternate' });
  }

  /* ---- sparks: embers, fireflies, leaves, stars, pollen, rain and gold, drawn from small ready-made sprites */
  const sprites = {};
  function sprite(kind, col) {
    const key = kind + col; if (sprites[key]) return sprites[key];
    const c = document.createElement('canvas'), x = (c.width = c.height = 32, c.getContext('2d')); if (!x) return null;
    if (kind === 'leaf') { x.fillStyle = col; x.beginPath(); x.moveTo(4, 16); x.quadraticCurveTo(16, 4, 28, 16); x.quadraticCurveTo(16, 24, 4, 16); x.fill(); x.strokeStyle = '#0006'; x.beginPath(); x.moveTo(6, 16); x.lineTo(27, 16); x.stroke(); }
    else { const g = x.createRadialGradient(16, 16, 0, 16, 16, 16); g.addColorStop(0, '#fff'); g.addColorStop(.16, col); g.addColorStop(.4, col + '55'); g.addColorStop(1, col + '00'); x.fillStyle = g; x.fillRect(0, 0, 32, 32); }
    return (sprites[key] = c);
  }
  const rnd = (a, b) => a + Math.random() * (b - a);
  function born(h, kind, col, p, first) {
    const [w, ht] = h.box; Object.assign(p, { kind, col, t: 0, ph: rnd(0, 6.3), x: rnd(0, w) });
    if (kind === 'ember') Object.assign(p, { y: ht * rnd(.35, 1.02), vx: rnd(-6, 12), vy: rnd(-52, -18), s: rnd(5, 15), life: rnd(3, 7) });
    else if (kind === 'firefly') Object.assign(p, { y: ht * rnd(.2, .95), vx: rnd(-9, 9), vy: rnd(-6, 6), s: rnd(7, 15), life: rnd(4, 9) });
    else if (kind === 'leaf') Object.assign(p, { y: -8, vx: rnd(8, 26), vy: rnd(14, 30), s: rnd(6, 12), life: ht / 16 });
    else if (kind === 'rain') Object.assign(p, { y: rnd(-ht, 0), vx: -70, vy: rnd(420, 620), s: rnd(9, 20), life: 4 });
    else if (kind === 'gold') Object.assign(p, { y: -6, vx: rnd(-6, 6), vy: rnd(10, 26), s: rnd(5, 12), life: ht / 12 });
    else Object.assign(p, { y: ht * rnd(.02, .9), vx: rnd(-5, 5), vy: rnd(-4, 3), s: rnd(5, 12), life: rnd(4, 9) });
    if (first) { p.t = rnd(0, p.life * .8); p.x += p.vx * p.t; p.y += kind === 'rain' ? 0 : p.vy * p.t; }
    return p;
  }
  const crowd = h => { const area = h.box[0] * h.box[1], base = Math.min(h.mine ? 54 : 16, area / (h.mine ? 8200 : 13000)); return Math.round(base * (innerWidth < 700 ? .6 : 1) * (h.near ? 1.7 : 1)); };
  function draw(h, dt) {
    const cv = h.spark, x = cv.getContext('2d'), [w, ht] = h.box; if (!x || !w) return;
    if (cv.width !== w || cv.height !== ht) { cv.width = w; cv.height = ht; }
    const n = crowd(h) + h.burst, own = OWN[h.place], light = LIGHT[h.light], same = own.kind === light.kind;
    while (h.ps.length < n) { const second = !same && h.ps.length % 5 > 2; h.ps.push(born(h, second ? light.kind : own.kind, second ? light.spark : own.spark, { second }, true)); }
    if (h.ps.length > n) h.ps.length = n;
    x.clearRect(0, 0, w, ht);
    for (const p of h.ps) {
      p.t += dt; p.x += (p.vx + (p.kind === 'rain' ? 0 : Math.sin(p.t * 1.7 + p.ph) * (p.kind === 'leaf' ? 22 : 9))) * dt; p.y += (p.vy + (p.kind === 'firefly' ? Math.cos(p.t * 1.3 + p.ph) * 9 : 0)) * dt;
      if (p.t > p.life || p.y > ht + 24 || (p.vy < 0 && p.y < -12)) { born(h, p.kind, p.col, p); continue; }
      const u = p.t / p.life, fade = Math.min(1, u * 5, (1 - u) * 3);
      if (p.kind === 'rain') { x.globalCompositeOperation = 'source-over'; x.globalAlpha = .2; x.strokeStyle = p.col; x.beginPath(); x.moveTo(p.x, p.y); x.lineTo(p.x - p.s * .16, p.y + p.s); x.stroke(); continue; }
      const im = sprite(p.kind, p.col); if (!im) return;
      if (p.kind === 'leaf') { x.globalCompositeOperation = 'source-over'; x.globalAlpha = .62 * fade; x.save(); x.translate(p.x, p.y); x.rotate(p.t * 1.1 + p.ph); x.scale(1, .45 + .5 * Math.abs(Math.sin(p.t * 1.9 + p.ph))); x.drawImage(im, -p.s / 2, -p.s / 2, p.s, p.s); x.restore(); continue; }
      x.globalCompositeOperation = 'lighter';
      x.globalAlpha = fade * (p.kind === 'firefly' ? .25 + .6 * Math.pow(Math.max(0, Math.sin(p.t * 1.4 + p.ph)), 2) : p.kind === 'star' ? .3 + .45 * Math.abs(Math.sin(p.t * 1.1 + p.ph)) : .75);
      x.drawImage(im, p.x - p.s / 2, p.y - p.s / 2, p.s, p.s);
    }
    x.globalAlpha = 1;
  }
  function tick(t) {
    raf = requestAnimationFrame(tick); if (document.hidden || t - last < 32) return;
    const dt = Math.min(.08, (t - last) / 1000); last = t;
    for (const h of seats.values()) if (h.moving && h.ready && h.shown) { draw(h, dt); if (h.burst) h.burst = Math.max(0, h.burst - dt * 26 | 0); }
  }
  const pump = () => { const go = [...seats.values()].some(h => h.moving); if (go && !raf) { last = 0; raf = requestAnimationFrame(tick); } else if (!go && raf) { cancelAnimationFrame(raf); raf = 0; } };
  function measure(h) {
    const w = h.root.clientWidth, ht = h.root.clientHeight; h.shown = w > 0 && ht > 0; // a phone hides the opponents you aren't looking at
    if (h.shown) { h.box = [w, ht]; dress(h); }
  }
  const watch = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(list => { for (const e of list) for (const h of seats.values()) if (h.root === e.target) measure(h); });

  function drop(h) { if (watch) watch.unobserve(h.root); h.anims.forEach(a => { try { a.cancel(); } catch (e) {} }); h.root.remove(); for (const c of [h.low, h.high, h.top, h.spark]) c.width = c.height = 0; seats.delete(h.key); }
  function clear() { for (const h of [...seats.values()]) drop(h); files.clear(); pump(); }

  /* sync({ mode, gid, seats: [{ pi, mine, doms, score, target, side, hand, act }] })
     side is the player's section on the board; for your own seat, hand is the hand below it and both share one scene. */
  function sync(o) {
    if (!o || o.mode === 'off' || !o.seats || !o.seats.length) { if (seats.size) clear(); return; }
    const keep = new Set();
    for (const s of o.seats) {
      if (!s.side) continue;
      const key = o.gid + ':' + s.pi; keep.add(key);
      let h = seats.get(key); const fresh = !h; if (fresh) { h = make(key); seats.set(key, h); if (watch) watch.observe(h.root); }
      const p = pick(s.doms), moving = o.mode === 'moving', was = h.score, near = s.target > 0 && s.score >= s.target - 1;
      const change = fresh || h.moving !== moving || h.place !== p.place || h.light !== p.light || was !== s.score || h.near !== near;
      if (h.place !== p.place || h.light !== p.light) h.ps = [];
      Object.assign(h, p, { mine: !!s.mine, moving, score: s.score, target: s.target, near });
      h.root.className = `home ${h.mine ? 'mine' : 'theirs'} ${moving ? 'moving' : 'still'}${h.ready ? ' ready' : ''}`; h.root.dataset.place = p.place; h.root.dataset.light = p.light;
      // put the scene behind the seat: your base and hand share a frame, an opponent's section is its own frame
      if (s.hand) { const f = document.createElement('div'); f.className = 'homeframe' + (s.act ? ' act' : ''); s.side.before(f); f.append(h.root, s.side, s.hand); h.frame = f; }
      else { s.side.prepend(h.root); h.frame = s.side; }
      mark(h); if (change) level(h);
      if (!fresh && moving && was !== null && s.score > was) { // a point: the whole place flares, then settles a little brighter
        h.burst = h.mine ? 40 : 14;
        try { h.high.animate([{ opacity: 1 }, { opacity: 1, offset: .25 }, { opacity: .3 }], { duration: 1700, easing: 'ease-out' }); } catch (e) {}
      }
      if (change && h.shown) dress(h);
      if (!moving && h.spark.width) h.spark.width = h.spark.height = 0;
    }
    for (const h of [...seats.values()]) if (!keep.has(h.key)) drop(h);
    pump();
    // sizes are known once the board has laid out; without an observer, measure on the next frame
    if (!watch) { clearTimeout(wake); wake = setTimeout(() => seats.forEach(measure), 0); }
  }
  return { sync, clear, pick, seats, files, PLACES };
})();

/* ?debug&demo=home[&me=Fury,Chaos][&op=Calm,Order][&pts=7][&oppts=3][&n=4][&units=3][&home=still][&layout=lanes]: opens a table on two chosen homes,
   for looking at the art. Uses the same ?debug hook as the other demos in app.js. */
if (/[?&]debug\b/.test(location.search) && /[?&]demo=home\b/.test(location.search)) (() => {
  const q = new URLSearchParams(location.search), num = (k, d) => q.has(k) ? +q.get(k) : d;
  const iv = setInterval(() => {
    const R = window.__rift, RB = window.RB; if (!R || !RB || !RB.cards || !RB.cards().length) return; clearInterval(iv);
    const S = R.S, leg = (k, d) => { const w = (q.get(k) || d).split(','), all = RB.cards().filter(c => c.type === 'L'); return all.find(c => w.length > 1 ? c.dom.length === 2 && w.every(x => c.dom.includes(x)) : c.dom.includes(w[0])) || all[0]; };
    const others = ['Mind,Chaos', 'Body,Order'], n = Math.max(2, Math.min(4, num('n', 2))), legs = [leg('me', 'Fury,Mind'), leg('op', 'Calm,Chaos'), ...others.map(d => leg('', d))].slice(0, n);
    if (q.has('home')) S.home = q.get('home');
    if (q.has('layout')) S.layout = q.get('layout');
    R.startGame(legs.map((l, k) => RB.buildStarter(l.i, k + 3)), ['You', 'Bot', 'Rowan', 'Sage'].slice(0, n), Array(n).fill(false), n === 2 ? 'duel' : 'ffa', { first: 0, pickBfs: false });
    S.mode = 'bot'; S.coverFor = 0;
    const G = S.G; for (let k = 0; k < 40 && G.pend; k++) RB.act(G, G.pend.pi, { t: 'answer', uids: [], auto: true });
    const units = RB.cards().filter(c => c.type === 'U' && c.img && c.m >= 2);
    G.P.forEach((p, pi) => {
      for (let k = 0; k < num('units', 2) && p.deck.length; k++) { const o = G.O[p.deck.pop()], mine = units.filter(c => c.dom.some(d => legs[pi].dom.includes(d))); o.c = mine[(k * 37 + pi * 11) % mine.length].i; o.zone = 'base'; o.own = o.ctl = pi; o.exh = false; }
      const pts = num(pi ? 'oppts' : 'pts', 0); p.pts = pts; if (G.teamPts) G.teamPts[G.teams ? G.teams[pi] : pi] = pts;
    });
    S.cover = false; S.rollUntil = 0; G.names[0] = 'You'; R.nav('game');
  }, 150);
})();
