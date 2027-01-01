/* How the painted effects are staged: one short scene for every spell style, unit arrival, attack and board moment.
   Pictures and colors come from vfx.js. Timing, sounds and what happened come from app.js, which also supplies the small
   helpers used here (pAdd, pSparks, pMotes, mid, rnd ...). Every scene clears off its cards within about a second. */
const RiftScenes = (() => {
  let FX_SLOW = 1, S, FX, RM, PHONE, lite, rnd, mid, ptRect, spAt, card, pAdd, pSparks, pMotes, pShake, pStun, spGlyphFly, shake; // app.js's own helpers, handed over once by use()
  /* How strong the card behind an effect is: about .55 for the cheapest, never more than 1.06 for the strongest. It sets the size, the sparks and the shaking of
     everything a scene draws, and the small ones skip the light rays. Each scene keeps its own value, also for the parts that start later. */
  let KP = .8; const powered = (k, f) => { const o = KP; KP = Math.max(.52, Math.min(1.06, k || .8)); try { return f(); } finally { KP = o; } }, keep = f => { const k = KP; return f && ((...a) => powered(k, () => f(...a))); };
  const might = m => .50 + Math.min(10, Math.max(0, m || 0)) * .056, cost = c => c ? .52 + Math.min(8, (c.e || 0) + (c.p || 0) * .6) * .067 : .75, rank = c => !c ? .75 : c.type === 'U' ? Math.max(might(c.m), cost(c) - .08) : cost(c);
  const use = h => {
    ({ FX_SLOW, S, FX, RM, PHONE, lite, rnd, mid, ptRect, spAt, card, pAdd, pSparks, pMotes, pShake, pStun, spGlyphFly, shake } = h); V.slow = FX_SLOW;
    const l = h.lite, sp = h.pSparks, mo = h.pMotes, sh = h.pShake; lite = () => l() * KP; pSparks = (c, p, n, o) => sp(c, p, Math.max(3, Math.round(n * KP)), Object.assign({}, o, o && o.speed ? { speed: o.speed * (.5 + .5 * KP) } : {})); pMotes = (r, c, n, ...q) => mo(r, c, Math.max(3, Math.round(n * KP)), ...q); pShake = px => { if (KP > .72) sh(px * KP * KP); };
  };
  const V = RiftVFX, TAU = Math.PI * 2, C = (x, y) => ({ x, y }), later = (f, ms) => setTimeout(keep(f), ms * FX_SLOW), big = () => innerWidth < 700 ? .82 : 1;
  /* one painted picture on the canvas: name, place, width in px, how long, colors, and how it moves */
  const art = (name, c, w, ms, pal, o) => { // o.fit: this one has to match something on the table, so it keeps its size
    o = o || {}; if (KP < .68 && name === 'rays' && o.add) return; const k = o.fit ? 1 : KP, q = { shape: 'art', art: name, x: c.x, y: c.y, life: ms, pal: V.pal(pal), a: 1, vx: 0, vy: 0, drag: 1, keep: true }; Object.assign(q, o); q.w = (o.w || w) * (o.full ? 1 : big()) * k; if (o.w0 !== undefined) q.w0 = o.w0 * k; if (o.end) q.end = keep(o.end); if (name === 'halo') q.a *= .62 + .30 * Math.min(1.1, KP); pAdd(q); };
  const wide = r => Math.max(r.width, PHONE() ? 50 : Math.min(82, innerWidth * .055)); // effects keep their size on small cards
  const kindOf = p => String(p).split('#')[0], skin = (kind, name) => V.artOf(name, kind); // what shapes an effect, and the same under a card's own colors
  const rockOf = p => { const q = /#(..)(..)(..)/.exec(p); if (!q) return rockBy(p); const [r, g, b] = q.slice(1).map(v => parseInt(v, 16)); return b > r * 1.1 ? (r > g * 1.05 ? 'void' : 'frost') : g > r ? 'dirt' : b > g * 1.15 ? 'void' : 'molten'; }; // under a card's own color the stones follow it
  const rockBy = p => /void|Chaos|shadow|arcane/.test(p) ? 'void' : /frost|ice|Mind|storm|moon|sea|wind|cloud|gem|Calm/.test(p) ? 'frost' : /nature|Body|sand|root|stone|fae/.test(p) ? 'dirt' : 'molten';
  const dustOf = h => ({ void: '92,74,128', frost: '120,150,175', dirt: '122,98,70' })[h] || '104,66,48';
  const foot = r => C(r.left + r.width / 2, r.bottom - r.height * .06);
  const bits = (leaf, c, pal, n, o) => { o = o || {}; for (let i = 0, m = Math.round(n * lite()); i < m; i++) { const an = o.up ? -Math.PI / 2 + rnd(-1, 1) : rnd(0, TAU), sp = rnd(o.min || 1.5, o.speed || 6); pAdd({ x: c.x + rnd(-1, 1) * (o.jx || 6), y: c.y + rnd(-1, 1) * (o.jy || 6), vx: Math.cos(an) * sp, vy: Math.sin(an) * sp, g: o.g === undefined ? .10 : o.g, drag: o.drag || .95, leaf, rot: rnd(0, 6), vr: rnd(-.14, .14), size: rnd(o.s0 || 3, o.s1 || 6.5), life: rnd(o.l0 || 600, o.l1 || 1200), color: '#fff', pal: V.pal(pal), hold: 2.4, delay: (o.delay || 0) + rnd(0, o.spread || 80) }); } };
  const ring = (c, w, ms, pal, o) => { o = o || {}; const e = o.emb || V.EMB[V.pal(pal)] || 'c_mind', flat = o.flat ? o.sy || .42 : 1; // a rune circle: writing outside, emblem inside, turning against each other
    art('halo', c, w * 1.5, ms, pal, { add: true, a: .55, sy: flat, fin: .2, delay: o.delay });
    art('c_ring' + (o.n || 1 + (Math.random() * 3 | 0)), c, w, ms, pal, Object.assign({ w0: w * (o.from || .5), rot: rnd(0, 6), vr: .012, fin: .1, fout: .3, delay: o.delay }, o.flat ? { sy: flat, rot: 0, vr: 0 } : {}));
    if (o.bare) return; art(V.has(e) ? e : 'c_mind', c, w * .74, ms * .94, pal, Object.assign({ w0: w * .2, rot: rnd(0, 6), vr: -.022, fin: .14, fout: .3, delay: (o.delay || 0) + 50 }, o.flat ? { sy: flat, rot: 0, vr: 0 } : {})); };
  /* smoke first dark then gone, a wall of dust along the table, light behind: the shared body of every blow */
  function blow(r, pal, p, o) {
    if (!r) return; o = o || {}; const c = mid(r), w = wide(r) * (p || 1), f = foot(r);
    art('halo', c, w * 4.6, 420, pal, { add: true, a: .9, fin: 0, fout: .8 });
    art('shock', C(f.x, f.y - w * .1), w * 3.3, 620, pal, { fin: 0, fout: .15 });
    art(o.art || 'boom', C(c.x, c.y - w * .12), w * 2.75, o.ms || 640, pal, { fin: 0, fout: .1, rot: o.art ? 0 : rnd(-.5, .5), sx: Math.random() < .5 ? 1 : -1 });
    if (o.rays !== false) art('rays', c, w * 3.6, 300, pal, { add: true, fin: 0, fout: .8, rot: rnd(0, 6), w0: w * 1.2 });
    pSparks(c, V.pal(pal), Math.round(10 * (p || 1)), { speed: 8 * (p || 1), g: .16, white: .2 });
    if (KP > .90) { later(() => art('shock', C(f.x, f.y - w * .1), w * 4, 700, pal, { fin: 0, fout: .2, a: .7 }), 120); art('cracks', f, w * 2.6, 900, pal, { sy: .56, fin: 0, fout: .5 }); } // only the strongest cards break the ground
  }
  /* the element a blow lands with */
  const EL = { frost: 'ice', void: 'void', shadow: 'void', storm: 'bolt', holy: 'sun', moon: 'sun', nature: 'root', wind: 'wind', sand: 'sand', Calm: 'water', Mind: 'star', Body: 'root', Chaos: 'void', Order: 'sun' };
  function hit(r, L, p) {
    if (!r) return; p = p || 1; const c = mid(r), f = foot(r), pal = tone(L), w = wide(r) * p, k = EL[kindOf(pal)];
    if (k === 'ice') { art('shardburst', C(f.x, f.y + w * .1), w * 3, 760, pal, { ay: .80, fin: 0 }); art('halo', c, w * 4, 420, pal, { add: true, fin: 0, fout: .8 }); art('shock', f, w * 2.8, 560, pal, { fin: 0 }); for (let i = 0; i < 9 * lite(); i++) pAdd({ shape: 'shard', ch: 'n', x: c.x, y: c.y, vx: rnd(-6, 6), vy: rnd(-7, 2), g: .22, size: rnd(3, 7), rot: rnd(0, 6), vr: rnd(-.2, .2), life: rnd(500, 850), color: '#fff', pal }); return; }
    if (k === 'void') { art('swirl', c, w * 2.9, 620, pal, { w0: w * 3.6, w: w * .5, rot: rnd(0, 6), vr: .13, go: q => q * q, fin: .1, fout: .1 }); later(() => blow(r, pal, p * .86, { rays: false }), 210); return; }
    if (k === 'bolt') { strike(r, pal, 1); blow(r, pal, p * .8); return; }
    if (k === 'sun') { art('blaze', C(f.x, f.y), w * 1.25, 560, pal, { fps: 18, ay: 1, sy: 1.7, grow1: .2, add: true, a: .9 }); blow(r, pal, p * .84); return; }
    if (k === 'root' && kindOf(pal) !== pal && rockOf(pal) === 'frost') { art('shardburst', C(f.x, f.y + w * .1), w * 2.8, 760, pal, { ay: .80, fin: 0 }); art('halo', c, w * 3.6, 420, pal, { add: true, fin: 0, fout: .8 }); art('shock', f, w * 2.8, 560, pal, { fin: 0 }); return; }
    if (k === 'root') { art('vines', C(f.x, f.y), w * 3.3, 860, pal === 'Body' ? 'nature' : pal, { ay: .78, fin: 0 }); art('shock', f, w * 3, 600, pal, { fin: 0 }); art('halo', c, w * 3.6, 420, pal, { add: true, fin: 0, fout: .8 }); FX.rocks(f, Math.round(7 * lite()), { hue: 'dirt', sp0: 60, sp1: 240, vz0: 260, vz1: 620, r0: 3, r1: 7 }); return; }
    if (k === 'water') { art('splash', C(f.x, f.y), w * 3, 720, pal, { ay: .84, fin: 0 }); art('halo', c, w * 3.6, 420, pal, { add: true, fin: 0, fout: .8 }); bits('petal', c, pal, 7, { up: true, speed: 6 }); return; }
    if (k === 'wind') { art('tornado', C(f.x, f.y), w * 1.9, 620, pal, { fps: 16, ay: 1 }); art('shock', f, w * 3, 560, pal, { fin: 0 }); bits('feather', c, pal, 6, { up: true }); return; }
    if (k === 'star') { blow(r, pal, p * .84); bits('star', c, pal, 8, { g: 0, speed: 7, s0: 3, s1: 7 }); return; }
    blow(r, pal, p);
  }
  const tone = L => { const k = L.el || L.pal || V.pal(L.A); return L.name && !/^~/.test(k) ? skin(k, L.name) : k; };
  function strike(r, pal, n) { const f = foot(r), top = Math.min(-20, f.y - 260), H = f.y - top; for (let i = 0; i < n; i++) later(() => { pAdd({ shape: 'zap', pts: [C(f.x + rnd(-50, 50), top), f], x: f.x, y: f.y, size: 5, life: 340, color: '#fff', pal: V.pal(pal), hold: 1.2, keep: true }); art('cracks', f, wide(r) * 2.4, 620, pal, { sy: .55, fin: 0, fout: .5, rot: 0 }); art('halo', C(f.x, f.y - H * .2), wide(r) * 5, 260, pal, { add: true, fin: 0, fout: .9 }); }, i * 95); }
  const at = x => x.tg.length ? x.tg : [ptRect(x.center, 84)];
  const quake = (ms, px) => later(() => pShake(px), ms);

  /* ---------------------------------------------------------------- the twenty-five spell styles */
  const SPELL = {
    bolt(x) { const p = tone(x.L); at(x).forEach((r, i) => { const b = mid(r), a = x.from; art('comet', a, 74, 380, p, { path: [a, C((a.x + b.x) / 2, Math.min(a.y, b.y) - 60), b], ease: k => k * k * (3 - 2 * k), along: true, dir0: Math.atan2(b.y - a.y, b.x - a.x), ay: .8, fps: 18, fin: .05, fout: 0, halo: 1.8, delay: i * 110, end: () => { hit(r, x.L, 1); pShake(3); } }); }); },
    beam(x) {
      const p = tone(x.L); art('swirl', x.from, 40, 340, p, { w0: 190, rot: 0, vr: .2, fin: .2, fout: .1 }); art('rays', x.from, 210, 700, p, { add: true, w0: 40, rot: 1, vr: .02, delay: 180 });
      at(x).forEach((r, i) => { const b = mid(r), d = 260 + i * 100; pAdd({ shape: 'line', x1: x.from.x, y1: x.from.y, x2: b.x, y2: b.y, x: b.x, y: b.y, size: 16, life: 620, color: x.L.A, pal: V.pal(p), delay: d, hold: 3.2, keep: true }); later(() => hit(r, x.L, 1.15), d + 90); later(() => art('cracks', foot(r), wide(r) * 2.6, 760, p, { sy: .6, fout: .5 }), d + 160); }); quake(340, 5); quake(470, 4);
    },
    meteor(x) {
      const p = tone(x.L), ts = x.tg.length ? x.tg : [0, 1, 2].map(() => ptRect(C(x.center.x + rnd(-150, 150), x.center.y + rnd(-50, 50)), 66));
      ts.forEach((r, i) => { const b = foot(r), s = i % 2 ? -1 : 1, a = C(b.x + s * rnd(120, 230), -130), w = Math.max(118, wide(r) * 1.7); art('shock', b, wide(r) * 1.5, 480, 'shadow', { at: 3, a: .4, delay: i * 140, fin: .5, fout: 0 }); // its shadow gathers
        art('comet', a, w, 500, p, { path: [a, C((a.x + b.x) / 2 + s * 14, (a.y + b.y) / 2), b], ease: k => k * k, along: true, dir0: Math.atan2(b.y - a.y, b.x - a.x), ay: .84, fps: 20, fin: 0, fout: 0, halo: 1.9, delay: i * 140, end: () => { art('cracks', b, wide(r) * 3.6, 1100, p, { sy: .6, fin: 0, fout: .5 }); hit(r, x.L, 1.35); FX.rocks(b, Math.round(9 * lite()), { hue: rockOf(p), sp0: 80, sp1: 380, vz0: 320, vz1: 820, r0: 2.5, r1: 8 }); pShake(6); } }); });
    },
    storm(x) {
      const p = tone(x.L); at(x).forEach((r, i) => { const f = foot(r), d = i * 130; for (let k = 0; k < 5; k++) pAdd({ shape: 'smoke', x: f.x + rnd(-80, 80), y: Math.max(20, r.top - 120) + rnd(-20, 20), size: rnd(18, 32), vx: rnd(-.5, .5), life: 760, color: '#4a5478', a: .9, delay: d }); later(() => { strike(r, p, 3); }, d + 90); later(() => { blow(r, p, .95); pStun(r); }, d + 130); }); quake(130, 4); quake(260, 3);
    },
    slash(x) {
      const p = tone(x.L); at(x).forEach((r, i) => { const c = mid(r), w = wide(r); later(() => { art('slash', c, w * 3.7, 300, p, { rot: .75, ay: .36, fin: 0, fout: 0, span: 1.05 }); art('halo', c, w * 3.4, 260, p, { add: true, fin: 0, fout: .8 }); }, i * 140);
        later(() => { art('slash', c, w * 3.7, 300, p, { rot: Math.PI - .75, sy: -1, ay: .36, fin: 0, fout: 0, span: 1.05 }); hit(r, x.L, .72); pShake(3); }, i * 140 + 120); });
    },
    blink(x) {
      const p = tone(x.L), ts = at(x), start = x.src ? mid(x.src) : x.from; let a = start, t = 0;
      if (x.src) { art('swirl', start, 30, 280, p, { w0: x.src.width * 2, rot: 0, vr: .25 }); }
      ts.forEach(r => { const b = mid(r), s = a, d = t, w = wide(r); later(() => {
        const L = Math.hypot(b.x - s.x, b.y - s.y), an = Math.atan2(b.y - s.y, b.x - s.x); art('slash', C((s.x + b.x) / 2, (s.y + b.y) / 2), Math.max(120, L * 1.35), 260, p, { full: true, fit: true, rot: an, sy: clamp01(130 / Math.max(L, 1)) * .8, ay: .36, fin: 0, fout: 0, span: 1.05 });
        art('slash', b, w * 3.4, 280, p, { rot: an + .9, ay: .36, fin: 0, fout: 0, span: 1.05 }); later(() => { art('slash', b, w * 3.4, 280, 'white', { rot: an + 2.3, sy: -1, ay: .36, fin: 0, fout: 0, span: 1.05 }); hit(r, x.L, .7); }, 70); }, d); a = b; t += 170; });
      if (x.src && ts.length) later(() => { art('swirl', start, x.src.width * 2.2, 380, p, { w0: 20, rot: 0, vr: .2 }); pSparks(start, V.pal(p), 10, { speed: 5, g: 0 }); }, t);
    },
    execute(x) {
      const p = tone(x.L), axe = /guillotine|execution|harvest|blood|ruination|deathgrip/i.test((card(x.e.c) || {}).name || '');
      at(x).forEach((r, i) => { const c = mid(r), f = foot(r), d = i * 160, w = wide(r); ring(C(f.x, f.y), w * 2.7, 820, p, { flat: true, emb: 'c_void', delay: d, from: 1.5 });
        if (axe) { later(() => { const n = 210; art('axe', C(c.x + w * .75, c.y + w * .5), w * 2.5, 640, 'steel', { hp: V.pal(p), rot: 1.5, vr: 0, ax: .62, ay: .92, fin: .15, fout: .3, halo: 1.5, swing: [1.55, -.28, .34] }); later(() => { art('slash', c, w * 3.6, 300, p, { rot: 1.2, ay: .36, fin: 0, fout: 0, span: 1.05 }); }, n); }, d + 130); }
        else { const top = C(c.x, r.top - 250), b = C(c.x, f.y); art('sword', top, w * 1.2, 720, p, { path: [top, C(c.x, r.top - 60), b], ease: k => Math.min(1, k / .34) ** 3, ay: .985, fin: .08, fout: .28, halo: 2.4, delay: d + 60 }); }
        later(() => { hit(r, x.L, 1.15); art('cracks', f, w * 3, 1000, p, { sy: .55, fin: 0, fout: .5 }); pShake(6); }, d + 60 + 245 + (axe ? 110 : 0)); });
    },
    bind(x) {
      const p = tone(x.L); at(x).forEach(r => { const c = mid(r), f = foot(r), w = wide(r); ring(f, w * 2.4, 1150, p, { flat: true });
        [-.24, .10, .40].forEach((q, i) => art('chain', C(c.x, c.y + r.height * q), w * 1.72, 1080 - i * 60, p, { fit: true, w0: w * 3.6, fps: 8 + i * 2, ph: i, fin: .12, fout: .22, delay: i * 70, go: k => Math.min(1, k * 4) ** .6 })); later(() => { pSparks(c, V.pal(p), 12, { speed: 6, g: .1 }); art('halo', c, w * 3.6, 380, p, { add: true, fin: 0, fout: .8 }); }, 270); });
    },
    shield(x) {
      const p = tone(x.L), ts = x.tg.length ? x.tg : [spAt(`[data-lane="base${x.by}"]`) || ptRect(x.center, 80)];
      ts.forEach(r => { const c = mid(r), D = Math.min(Math.max(r.width, r.height) * 1.62, 460); art('dome', c, D, 1150, p, { full: true, fit: true, fin: 0, fout: .3, span: 1.9, halo: 1.15 }); ring(C(c.x, c.y + D * .42), D * 1.15, 1000, p, { flat: true, bare: true, n: 1 }); pMotes(r, V.pal(p), 8, -1); });
    },
    ward(x) {
      const p = tone(x.L), c = x.center, w = Math.min(330, innerWidth * .56); ring(c, w, 1000, p, { from: 1.5 }); art('dome', c, w * .7, 900, p, { full: true, fin: 0, fout: .4, span: 1.8 }); art('rays', c, w * 1.7, 620, p, { add: true, w0: w * .4, rot: 0, vr: .01, delay: 170 });
      later(() => { art('shock', C(c.x, c.y + w * .12), w * 1.7, 620, p, { full: true, fin: 0 }); pSparks(c, V.pal(p), 24, { speed: 11, g: 0 }); pShake(4); }, 230);
    },
    nova(x) {
      const p = tone(x.L), c = x.tg.length ? mid(x.tg[0]) : x.center, w = Math.min(270, innerWidth * .56); art('swirl', c, w * .12, 300, p, { full: true, w0: w * 1.1, rot: 0, vr: .24, fin: .2, fout: .05, go: k => k * k }); art('halo', c, w * 1.6, 320, p, { add: true, a: .7, fin: .7, fout: .1, full: true });
      later(() => { art('cracks', c, w * 1.25, 1300, p, { full: true, sy: .62, fin: 0, fout: .5 }); art('halo', c, w * 2.2, 480, p, { full: true, add: true, a: .7, fin: 0, fout: .85 }); art('rays', c, w * 2.1, 460, p, { full: true, add: true, w0: w * .5, fin: 0, fout: .8 }); art('shock', C(c.x, c.y + w * .08), w * 2, 760, p, { full: true, fin: 0 }); art('boom', C(c.x, c.y - w * .05), w * 1.3, 800, p, { full: true, fin: 0, fout: .1 }); pSparks(c, V.pal(p), 34, { speed: 13, g: .06, white: .2 }); FX.rocks(c, Math.round(14 * lite()), { hue: rockOf(p), sp0: 120, sp1: 520, vz0: 400, vz1: 950, r0: 3, r1: 9 }); pShake(8); }, 270);
      later(() => x.tg.slice(1).forEach(r => hit(r, x.L, .85)), 330);
    },
    time(x) {
      const p = tone(x.L), c = x.center, w = Math.min(320, innerWidth * .6); art('halo', c, w * 1.6, 1300, p, { full: true, add: true, a: .7, fin: .2 }); art('c_ring1', c, w * 1.24, 1300, p, { full: true, w0: w * .5, vr: -.05 }); art(V.has('c_time') ? 'c_time' : 'c_mind', c, w, 1300, p, { full: true, w0: w * .3, vr: .012 });
      for (const [L, v] of [[.52, .34], [.34, .06]]) art('sword', c, w * .20 * (L / .4), 1250, p, { full: true, ay: .30, vr: -v, rot: 0, fin: .15 }); // the hands run backwards
      for (let i = 0; i < 12; i++) pAdd({ shape: 'glyph', ch: '◆', orbit: true, cx: c.x, cy: c.y, rad: w * .72, vrad: -.7, ang: i * TAU / 12, va: -.05, size: 11, life: 1150, color: '#fff', pal: V.pal(p), fadeIn: .2 }); later(() => { art('hoop', c, w * 2, 520, p, { full: true, w0: w * .8, fin: 0 }); }, 900);
    },
    gust(x) {
      const p = tone(x.L); at(x).forEach(r => { const c = mid(r), f = foot(r), w = wide(r); art('shock', f, w * 2.8, 620, p, { fin: 0 }); art('tornado', C(f.x, f.y + 6), w * 2.5, 980, p, { fps: 17, ay: 1, sy: 1.15, grow1: .22, fin: .08, fout: .3 }); bits(kindOf(p) === 'nature' || kindOf(p) === 'Calm' ? 'leaf' : 'feather', c, p, 9, { up: true, speed: 9, g: -.02, l0: 700, l1: 1200, jx: w * .4 }); spGlyphFly(c, x.from, '✦', x.L.B, { delay: 420, ms: 520, size: 17 }); });
    },
    duel(x) {
      const p = tone(x.L), ts = x.tg, c = ts.length >= 2 ? C((mid(ts[0]).x + mid(ts[1]).x) / 2, (mid(ts[0]).y + mid(ts[1]).y) / 2) : ts.length ? mid(ts[0]) : x.center; clash(c, 1, p); ts.forEach(r => ring(foot(r), wide(r) * 2.2, 800, p, { flat: true }));
    },
    eye(x) {
      const p = tone(x.L), c = x.center, w = Math.min(330, innerWidth * .62); art('rays', c, w * 1.5, 1150, p, { full: true, add: true, a: .6, rot: 0, vr: .006, w0: w * .7, fin: .3 }); ring(c, w * 1.24, 1200, p, { bare: true, n: 2 }); if (V.has('eye')) art('eye', c, w, 1150, p, { full: true, span: 2.6, fin: .1, fout: .22, w0: w * .8 }); pMotes(ptRect(c, w * .6), V.pal(p), 10, -1);
    },
    summon(x) { const p = tone(x.L), r = spAt(`[data-lane="base${x.by}"]`) || ptRect(x.center, 100), c = mid(r), w = Math.min(320, Math.max(150, r.width * .5)); gate(C(c.x, c.y + 14), w, p, 1000); },
    forge(x) {
      const p = 'tech', r = x.tg[0] || spAt(`[data-lane="base${x.by}"]`) || ptRect(x.center, 80), q = r.width > 200 ? ptRect(mid(r), 84) : r, f = foot(q), w = Math.max(q.width, 60); if (V.has('hammer')) [0, 330].forEach((d, i) => art('hammer', C(f.x + w * 1.15, f.y + w * .15), w * 2.1, 330, p, { delay: d, ax: .5, ay: .95, fin: .15, fout: .1, swing: [.55, -.62, .55] }));
      for (const d of [180, 510]) later(() => { const c = C(f.x, f.y - q.height * .3); art('halo', c, w * 3.6, 300, p, { add: true, fin: 0, fout: .8 }); art('rays', c, w * 2.6, 260, p, { add: true, fin: 0, fout: .7, rot: rnd(0, 6) }); pSparks(c, 'tech', 20, { speed: 9, g: .22, angle: -Math.PI / 2, spread: 1.3 }); pShake(2); }, d); later(() => hit(q, { A: '#ffae3c', B: '#fff0c6', el: 'tech' }, .6), 520);
    },
    buff(x) { const p = tone(x.L); at(x).forEach((r, i) => later(() => power(r, p, 1), i * 90)); },
    rally(x) {
      const p = tone(x.L), ts = x.tg.length ? x.tg : [...document.querySelectorAll('#app .cd[data-zn="bf"],#app .cd[data-zn="base"]')].filter(el => { const o = S.G && S.G.O[el.dataset.u]; return o && o.ctl === x.by; }).slice(0, 8).map(el => el.getBoundingClientRect()).filter(r => r.width);
      const lane = spAt(`[data-lane="base${x.by}"]`), c = lane ? mid(lane) : x.center; claim(c, Math.min(170, innerWidth * .3), p, 1250); ts.forEach((r, i) => later(() => power(r, p, .75), 220 + i * 70));
    },
    curse(x) {
      const p = tone(x.L); at(x).forEach(r => { const c = mid(r), f = foot(r), w = wide(r); art('swirl', f, w * 2.5, 1050, p, { sy: .42, w0: w * .5, rot: 0, fin: .1 }); if (V.has('limbs')) art('limbs', C(f.x, f.y + w * .16), w * 2.9, 1050, p, { ay: .84, fin: .04, fout: .1 }); pMotes(r, V.pal(p), 8, 1, { ch: '▼' }); for (let i = 0; i < 5 * lite(); i++) pAdd({ shape: 'smoke', x: c.x + rnd(-w * .5, w * .5), y: r.top + rnd(0, r.height * .5), vy: rnd(.3, 1), size: rnd(9, 15), life: 800, color: '#2c1c48', a: .8 }); });
    },
    dash(x) { const p = tone(x.L); x.tg.forEach(r => { const c = mid(r), w = wide(r), s = Math.random() < .5 ? 1 : -1; [-.32, .02, .34].forEach((q, i) => art('slash', C(c.x, c.y + r.height * q), w * (3.4 - i * .5), 340, p, { sy: (i % 2 ? -.4 : .4), sx: s, ay: .36, fin: 0, fout: 0, span: 1.05, delay: 240 + i * 60 })); art('shock', foot(r), w * 2.4, 520, p, { fin: 0, delay: 300 }); }); },
    ready(x) { const p = tone(x.L); at(x).forEach(r => { const c = mid(r), w = wide(r); art('rays', c, w * 3, 620, p, { add: true, w0: w, vr: .03 }); art('hoop', c, w * 2.5, 560, p, { w0: w * .4, fin: 0 }); pAdd({ shape: 'glyph', ch: '↻', x: c.x, y: c.y, size: 28, rot: 0, vr: .16, life: 720, color: '#fff', pal: V.pal(p), fadeIn: .15, keep: true }); pSparks(c, V.pal(p), 12, { speed: 6, g: 0 }); }); },
    draw(x) { const p = tone(x.L), a = spAt(`[data-pile="deck${x.by}"]`), b = spAt(`[data-pile="hand${x.by}"]`), pa = a ? mid(a) : x.center, pb = b ? mid(b) : x.from; ring(pa, 118, 760, p, {}); for (let i = 0; i < Math.min(3, x.e.n || 1); i++) { spGlyphFly(pa, pb, '▮', i % 2 ? x.L.B : x.L.A, { delay: 120 + i * 120, ms: 600, size: 24, lift: 110 }); later(() => bits('star', pb, p, 5, { g: 0, speed: 4, s0: 2.5, s1: 5 }), 720 + i * 120); } },
    runes(x) { const p = tone(x.L), r = spAt(`[data-pile="rdeck${x.by}"]`) || spAt(`[data-lane="base${x.by}"]`) || ptRect(x.from, 80), c = mid(r); ring(c, 140, 900, p, { flat: true }); art('blaze', C(c.x, c.y + 20), 74, 760, p, { fps: 16, ay: 1, sy: 1.3, grow1: .25, add: true }); for (let i = 0; i < 6 * lite(); i++) pAdd({ shape: 'glyph', ch: '◆', orbit: true, cx: c.x, cy: c.y - i * 9, rad: 46, squash: .4, ang: i * 1.05, va: .07, size: 13, life: 900, color: '#fff', pal: V.pal(p), fadeIn: .2, delay: i * 40 }); },
    sigil(x) { const p = tone(x.L); at(x).forEach(r => { const c = mid(r), w = wide(r); ring(c, w * 2.1, 950, p, {}); art('rays', c, w * 2.8, 640, p, { add: true, a: .7, w0: w * .6, delay: 140 }); pMotes(r, V.pal(p), 10, -1); }); },
  };
  const clamp01 = v => Math.max(.12, Math.min(1, v));

  /* ---------------------------------------------------------------- pieces several scenes share */
  function power(r, p, k) { const f = foot(r), c = mid(r), w = wide(r); ring(f, w * 2.1, 860, p, { flat: true, bare: true, n: 2 }); for (const [dx, q] of [[-.42, .8], [.42, .8], [0, 1.05]]) art('blaze', C(f.x + w * dx, f.y + 5), w * .95 * q * k, 780, p, { fps: 17, ph: q * 7 | 0, ay: 1, sy: 1.25, grow1: .28, fin: .05, fout: .35, a: .86 }); art('halo', c, w * 3, 760, p, { add: true, a: .6, fin: .15 }); for (let i = 0; i < 3; i++) pAdd({ shape: 'glyph', ch: '▲', x: c.x + (i - 1) * w * .36, y: r.top + r.height * .55, vy: -1.7 - (i === 1 ? .5 : 0), drag: .975, size: Math.min(24, w * .24), life: 820, color: '#fff', pal: V.pal(p), delay: 90 + i * 70, fadeIn: .15 }); }
  function gate(c, w, p, ms) { const e = V.EMB[V.pal(p)]; art('halo', c, w * 1.7, ms, p, { add: true, a: .8, sy: .5, fin: .2 }); ring(c, w * 1.35, ms, p, { flat: true, emb: e }); art('swirl', c, w, ms, p, { sy: .42, w0: w * .15, fin: .1, fout: .3 }); art('blaze', C(c.x, c.y + 8), w * .62, ms * .8, p, { fps: 17, ay: 1, sy: 1.05, grow1: .3, add: true, a: .85, delay: 120 }); later(() => { art('shock', c, w * 1.7, 620, p, { fin: 0 }); pSparks(c, V.pal(p), 18, { speed: 8, angle: -Math.PI / 2, spread: 1.2, g: .15, jx: w * .2 }); }, 260); }
  function clash(c, k, p) { const w = Math.min(230, innerWidth * .42) * k; if (V.has('sword')) for (const s of [-1, 1]) { const a = C(c.x + s * w * 1.5, c.y - w * .4); art('sword', a, w * .50, 760, s > 0 ? p : 'white', { full: true, path: [a, C(c.x + s * w * .6, c.y - w * .2), c], ease: q => Math.min(1, q / .22) ** 2, rot: s * .80, ay: .60, fin: .05, fout: .3, halo: 1.5 }); }
    later(() => { art('halo', c, w * 3.6, 420, p, { full: true, add: true, fin: 0, fout: .85 }); art('rays', c, w * 2.6, 460, p, { full: true, add: true, w0: w * .6, rot: rnd(0, 6), vr: .02, fin: 0, fout: .7 }); art('shock', C(c.x, c.y + w * .12), w * 2.6, 700, p, { full: true, fin: 0 }); art('boom', c, w * .95, 480, p, { full: true, fin: 0, a: .9 }); pSparks(c, V.pal(p), 30, { speed: 12, g: .18, white: .3 }); pShake(6); }, 175); }
  function claim(c, w, p, ms, wide, sy) { const W = wide || w * 2.1; ring(c, W, ms, p, { flat: true, sy, bare: true, from: .3 }); art('halo', c, W * 1.25, ms * .9, p, { full: true, add: true, a: .7, sy: sy || .42, w0: W * .4, fin: .1, fout: .55 }); art('rays', c, w * 2, ms * .55, p, { full: true, add: true, a: .4, vr: .006, fin: .1, fout: .6 }); art('shock', c, w * 1.9, 640, p, { full: true, fin: 0 }); pSparks(c, V.pal(p), 14, { speed: 7, angle: -Math.PI / 2, spread: 1.2 }); } // the ground is taken: a circle of the winner's color sweeps out to its edge

  /* ---------------------------------------------------------------- a unit reaches the table: its domain rises to meet it */
  const ARRIVE = {
    Fury(r, f, c, w, k, P) { art('cracks', f, w * 3.1, 1100, P, { sy: .56, fin: 0, fout: .5 }); for (const [dx, q, d] of [[-.55, .8, 0], [.55, .85, 60], [0, 1.1, 30]]) art('blaze', C(f.x + w * dx, f.y + 5), w * 1.1 * q, 740, P, { fps: 18, ph: d / 8 | 0, ay: 1, sy: k > 1 ? 1.5 : 1.05, grow1: .22, delay: d, fout: .35 }); FX.rocks(f, Math.round(6 * k * lite()), { hue: rockOf(P), sp0: 60, sp1: 280, vz0: 260, vz1: 640, r0: 2.5, r1: 6 }); },
    Calm(r, f, c, w, k, P) { art('splash', C(f.x, f.y + 2), w * 3.1, 780, P, { ay: .84, fin: 0 }); art('hoop', f, w * 3.6, 760, P, { sy: .4, w0: w * .6, delay: 90 }); bits('petal', c, 'fae', 7 * k, { up: true, speed: 6, g: .05 }); bits('leaf', c, 'nature', 4 * k, { up: true, speed: 5, g: .05 }); },
    Mind(r, f, c, w, k, P) { ring(f, w * 2.7, 920, P, { flat: true }); art('rays', c, w * 3.6, 620, P, { add: true, w0: w, vr: .012, fin: .1 }); for (let i = 0; i < 9 * k * lite(); i++) pAdd({ x: c.x + rnd(-w, w), y: r.top - rnd(60, 160), vx: rnd(-.4, .4), vy: rnd(5, 9), drag: .97, leaf: 'star', rot: 0, vr: .08, size: rnd(3, 6), life: rnd(420, 700), color: '#fff', pal: P, delay: rnd(0, 180), fadeIn: .2 }); },
    Body(r, f, c, w, k, P) { const cold = rockOf(P) === 'frost' && kindOf(P) !== P; art(cold ? 'shardburst' : 'vines', C(f.x, f.y + 2), w * (cold ? 2.8 : 3.5), cold ? 820 : 960, kindOf(P) === P ? 'nature' : P, { ay: cold ? .80 : .78, fin: 0 }); FX.rocks(f, Math.round(9 * k * lite()), { hue: kindOf(P) === P ? 'dirt' : rockOf(P), sp0: 70, sp1: 300, vz0: 260, vz1: 700, r0: 3, r1: 8 }); art('halo', c, w * 3.4, 520, P, { add: true, fin: 0, fout: .8 }); }, // roots for the warm ones, ice for the cold
    Chaos(r, f, c, w, k, P) { art('swirl', f, w * 3, 900, P, { sy: .42, w0: w * .4, fin: .06 }); if (k > 1 && V.has('limbs')) art('limbs', C(f.x, f.y + w * .16), w * 3.3, 1000, P, { ay: .84, fin: .03 }); strike(r, P, k > 1 ? 2 : 1); },
    Order(r, f, c, w, k, P) { art('rays', c, w * 4, 820, P, { add: true, w0: w * 1.2, vr: .008, fin: .1 }); ring(f, w * 2.7, 920, P, { flat: true }); art('blaze', C(f.x, f.y + 4), w * 1.35, 680, P, { fps: 14, ay: 1, sy: 1.8, grow1: .15, add: true, a: .8 }); bits('feather', c, 'cloud', 5 * k, { up: true, speed: 5, g: .04 }); },
    Colorless(r, f, c, w) { FX.dust(f, 5, { rx: w * .5, ry: 10, sp0: 20, sp1: 120 }); },
  };
  function arrive(r, dom, k, name) { if (!r) return; k = k || 1; const f = foot(r), c = mid(r), D = ARRIVE[dom] ? dom : 'Colorless', P = name ? skin(D, name) : D, big = KP > .90, w = wide(r); art('halo', c, w * 4, 460, P, { add: true, fin: 0, fout: .85 }); art('shock', C(f.x, f.y - 4), w * 3.4, 640, P, { fin: 0 }); if (big) later(() => art('shock', C(f.x, f.y - 4), w * 4.6, 760, P, { fin: 0, a: .8 }), 120); ARRIVE[D](r, f, c, w, big ? 1.4 : 1, P); pSparks(f, P, 10, { angle: -Math.PI / 2, spread: 1.25, speed: 6.5, g: .2, jx: w * .35 }); }
  /* a unit dies: it bursts, and its domain's color goes up as smoke */
  function death(r, col, name) { const c = mid(r), w = wide(r), p = name ? skin(V.pal(col), name) : V.pal(col); art('boom', c, w * 2.7, 620, p, { fin: 0, rot: rnd(-.5, .5) }); art('halo', c, w * 3.4, 340, p, { add: true, fin: 0, fout: .8 }); for (let i = 0; i < 9 * lite(); i++) pAdd({ shape: 'shard', x: rnd(r.left, r.right), y: rnd(r.top, r.bottom), vx: rnd(-5, 5), vy: rnd(-6, 1), g: .28, drag: .97, size: rnd(4, 9), rot: rnd(0, 6), vr: rnd(-.25, .25), life: rnd(650, 1000), color: '#fff', pal: p, hold: 2.4 }); for (let i = 0; i < 4 * lite(); i++) pAdd({ shape: 'smoke', x: c.x + rnd(-w * .3, w * .3), y: c.y, vx: rnd(-.5, .5), vy: rnd(-1.8, -.7), drag: .97, size: rnd(12, 20), life: rnd(800, 1200), color: '#4a4654', delay: rnd(80, 240) }); }
  /* might drains from a unit that was hit */
  function wound(r, n) { const c = mid(r), w = wide(r), a = Math.random() < .5 ? .7 : -.7; art('slash', c, w * (n >= 3 ? 3.5 : 2.8), 320, 'Fury', { rot: a, ay: .36, fin: 0, fout: 0, span: 1.05 }); if (n >= 3) later(() => art('slash', c, w * 3.3, 300, 'fire', { rot: Math.PI - a, sy: -1, ay: .36, fin: 0, fout: 0, span: 1.05 }), 90); art('halo', c, w * 2.8, 280, 'Fury', { add: true, fin: 0, fout: .8 }); pSparks(c, 'Fury', 8 + Math.min(12, n * 2), { speed: 8, g: .16 }); }

  /* ---------------------------------------------------------------- dragons: storm, flight (app.js flies it), impact, roar */
  function landed(T, P, name, k) { // k: 1 the Elder, .5 to .8 the others, by might
    const p = V.BURST[P.fire] || 'fire', w = Math.min(330, Math.min(innerWidth, innerHeight) * .5) * k, rockHue = P.rock || (p === 'frost' || p === 'gem' || p === 'sea' ? 'frost' : p === 'spirit' || p === 'arcane' ? 'void' : p === 'fire' || p === 'blood' ? 'molten' : 'dirt');
    art('cracks', T, w * 1.35, 2100, p, { full: true, sy: .66, fin: 0, fout: .4 }); art('halo', T, w * 2.4, 800, p, { full: true, add: true, a: .7, fin: 0, fout: .9 }); art('rays', T, w * 2.1, 700, p, { full: true, add: true, w0: w * .6, fin: 0, fout: .7, vr: .01 });
    art('shock', C(T.x, T.y + w * .05), w * 1.7, 760, p, { full: true, fin: 0 }); later(() => art('shock', C(T.x, T.y + w * .05), w * 2.3, 820, p, { full: true, fin: 0, a: .6, fout: .25 }), 150); art('boom', C(T.x, T.y - w * .08), w * 1.2, 820, p, { full: true, fin: 0 });
    for (const [dx, d] of k > .75 ? [[-.46, 60], [.46, 90], [-.2, 160], [.22, 200]] : [[-.36, 60], [.36, 100]]) art(p === 'frost' || p === 'gem' ? 'shardburst' : p === 'sea' ? 'splash' : p === 'fae' ? 'vines' : 'blaze', C(T.x + w * dx, T.y + w * .16), w * (p === 'frost' || p === 'gem' || p === 'sea' || p === 'fae' ? .72 : .36), 1050, p, { full: true, delay: d, ay: p === 'frost' || p === 'gem' ? .8 : p === 'sea' ? .84 : p === 'fae' ? .78 : 1, fps: p === 'frost' || p === 'gem' || p === 'sea' || p === 'fae' ? 0 : 17, sy: 1.15, grow1: .2, fout: .3 });
    if (p === 'storm' || p === 'arcane' || p === 'spirit' || k > .9) [0, 170, 380].slice(0, k > .9 ? 3 : 2).forEach((d, i) => later(() => { const b = C(T.x + (i - 1) * w * .5 + rnd(-20, 20), T.y + rnd(-20, 40)); pAdd({ shape: 'zap', pts: [C(b.x + rnd(-60, 60), -30), b], x: b.x, y: b.y, size: 6, life: 330, color: '#fff', pal: p, hold: 1.2, keep: true }); }, 40 + d));
    FX.rocks(T, Math.round((PHONE() ? 20 : 38) * k), { hue: rockHue, sp0: 90, sp1: 560, vz0: 420, vz1: 1150, r0: 2, r1: 7, stagger: .05 }); FX.embers(T, Math.round((PHONE() ? 34 : 70) * k), { pal: P.fire, sp0: 80, sp1: 520, g: -110, l0: .6, l1: 1.7, r0: 1.5, r1: 4 }); FX.dust(T, Math.round(8 * k), { col: dustOf(rockHue), rx: w * .2, ry: w * .1, sp0: 60, sp1: 240 });
    return V.roar(T, P, name, { w: Math.min(innerWidth * .74, innerHeight * .54) * (.36 + .64 * k), up: k > .9 ? 520 : 400, hold: k > .9 ? 820 : 560, onRoar(j, flip, W) { // its breath: a stream that widens and breaks up as it goes
      const L = W * (k > .9 ? .62 : .5), an = flip > 0 ? Math.PI * .90 : Math.PI * .10, up = an + Math.PI / 2, ms = k > .9 ? 860 : 620; art('halo', j, W * .55, ms, p, { full: true, add: true, fin: .05, fout: .5 });
      for (const [d, q, tilt, a] of [[0, 1, 0, .95], [50, .8, -.13, .85], [90, .86, .11, .85]]) art('blaze', j, L * .60 * q, ms - d, p, { full: true, rot: up + tilt, ay: .97, sy: 1.15, sx: q < 1 ? -1 : 1, fps: 24, ph: d / 9 | 0, grow1: .22, fin: .04, fout: .3, a, delay: d }); // the jet
      for (let i = 0, N = PHONE() ? 2 : 3; i < N; i++) { const a = an + rnd(-.16, .16), q = L * rnd(.95, 1.3), b = C(j.x + Math.cos(a) * q, j.y + Math.sin(a) * q); art('comet', j, L * rnd(.10, .17), 460, p, { full: true, path: [j, C((j.x + b.x) / 2, (j.y + b.y) / 2 - L * .03), b], along: true, dir0: a, ay: .55, w0: L * .06, fps: 22, ph: i * 3, fin: .03, fout: .5, delay: 60 + i * 60, sx: i % 2 ? 1 : -1 }); } // what flies ahead of it
      art('hoop', j, W * .62, 420, p, { full: true, w0: W * .08, fin: 0, fout: .95, a: .6 }); FX.embers(j, Math.round((PHONE() ? 16 : 34) * k), { pal: P.fire, ang: an, spread: .5, sp0: 200, sp1: 900, g: -60, l0: .4, l1: 1, r0: 1.5, r1: 4 }); shake(document.querySelector('#app .table'), 420, 3 + 4 * k, 0); } });
  }

  /* ---------------------------------------------------------------- Baron Nashor: the void opens around the middle of the table */
  function voidPit(D, dst) { // the rift opens, stone heaves up round it, limbs lash out
    const w = dst.width * 1.3, sq = Math.min(.8, dst.height / dst.width * 1.05); art('cracks', D, w * 1.25, 2500, BARON, { full: true, sy: sq, fin: .02, fout: .3 }); art('halo', D, w * 1.6, 2300, BARON, { full: true, add: true, a: .9, sy: sq, fin: .2 }); art('swirl', D, w * .92, 2300, BARON, { full: true, sy: sq, w0: w * .1, fin: .04, fout: .25, spin: .05 }); if (V.has('c_void')) ring(D, w * .95, 1300, BARON, { emb: 'c_void', from: 1.3, flat: true });
    const N = PHONE() ? 18 : 30; for (let i = 0; i < N; i++) { const a = i / N * TAU + rnd(-.1, .1), s = Math.sin(a), dz = (s + 1) / 2; art('rocks', C(D.x + Math.cos(a) * w * .42, D.y + s * w * .42 * sq + 10), w * (.10 + .07 * dz) * rnd(.8, 1.3), 2200, 'rockvoid', { full: true, at: 4 + (i * 7) % 4, ay: .95, sx: Math.random() < .5 ? 1 : -1, sy: 1.15, grow1: .10, delay: 80 + Math.abs(Math.cos(a)) * 120 + rnd(0, 160), fin: .03, fout: .22 }); }
  }
  const BARON = 'void#9a3cff8ff0e0'; // the violet veins and pale teal head of his model
  function voidBurst(D, dst) { const w = Math.max(dst.width, dst.height * 1.6) * 1.08; if (V.has('limbs')) { art('limbs', C(D.x, D.y + w * .16), w * 1.05, 1900, BARON, { full: true, ay: .80, fin: .02, fout: .1 }); } art('halo', D, w * 2.6, 900, BARON, { full: true, add: true, fin: 0, fout: .9 }); art('rays', D, w * 2, 900, BARON, { full: true, add: true, w0: w * .4, fin: 0, vr: .012 }); art('shock', D, w * 1.9, 950, BARON, { full: true, fin: 0 }); later(() => art('shock', D, w * 2.8, 1200, BARON, { full: true, fin: 0, a: .8 }), 170); art('boom', C(D.x, D.y - w * .06), w * 1.15, 950, BARON, { full: true, fin: 0 }); [0, 150, 330].forEach(d => later(() => { const b = C(D.x + rnd(-w * .4, w * .4), D.y + rnd(-20, 40)); pAdd({ shape: 'zap', pts: [C(b.x + rnd(-80, 80), -30), b], x: b.x, y: b.y, size: 6, life: 330, color: '#fff', pal: BARON, hold: 1.2, keep: true }); }, 40 + d)); }
  function burrow(c, i) { art('swirl', c, 120 + i * 6, 900, BARON, { sy: .42, w0: 40, fin: .05, spin: .12 }); art('rocks', C(c.x + rnd(-24, 24), c.y + 8), rnd(38, 72), 760, 'rockvoid', { at: 4 + (Math.random() * 4 | 0), ay: .95, grow1: .3, fin: .05, fout: .3 }); if (i % 2) art('puff', c, 92, 620, '#4a3a66', { fin: 0 }); }

  /* the stone round Baron Pit: a still painting, one canvas, made once for each size. Back row, sides, crystals, front row */
  const RIMS = {};
  function rim(w, h) {
    const key = w + 'x' + h; if (RIMS[key]) return RIMS[key].toDataURL ? RIMS[key].toDataURL('image/webp', .9) : ''; const q = Math.min(2, window.devicePixelRatio || 1), pad = Math.round(h * .14), c = V.canvas('', Math.round(w * q), Math.round((h + pad) * q)), x = c.getContext('2d'); let sd = 4242; const R = (a, b) => { sd = (sd * 16807) % 2147483647; return a + sd / 2147483647 * (b - a); }; x.scale(q, q); x.translate(0, pad);
    const rock = (px, py, s, ln) => V.put(x, 'rocks', 4 + (R(0, 3.99) | 0), 'rockvoid', px, py, s, { ay: .93, rot: ln || 0, sx: R(0, 1) < .5 ? 1 : -1, sy: R(1.05, 1.3) }), crys = (px, py, s, i) => { x.globalAlpha = .55; x.globalCompositeOperation = 'lighter'; V.put(x, 'halo', 0, 'void', px, py - s * .2, s * 1.5); x.globalCompositeOperation = 'source-over'; x.globalAlpha = 1; V.put(x, 'shardburst', i, 'void', px, py, s, { ay: .82 }); }, has = V.has('shardburst');
    const n1 = Math.max(9, Math.round(w / 38)); for (let i = 0; i <= n1; i++) rock(i / n1 * w + R(-8, 8), h * .10 + R(0, h * .02), h * R(.15, .24), R(-.15, .15));
    if (has) { crys(w * .055, h * .15, h * .30, 5); crys(w * .945, h * .15, h * .30, 5); }
    for (const sx of [0, 1]) for (let k = 0; k < 4; k++) rock(sx ? w - R(0, w * .02) : R(0, w * .02), h * (.30 + k * .19), h * R(.15, .21), sx ? -.35 : .35);
    if (has) { crys(w * .05, h * .99, h * .34, 5); crys(w * .95, h * .99, h * .34, 5); crys(w * .27, h * 1.0, h * .20, 5); crys(w * .77, h * 1.0, h * .20, 5); }
    const n2 = Math.max(8, Math.round(w / 44)); for (let i = 0; i <= n2; i++) rock(i / n2 * w + R(-10, 10), h * 1.03 + R(0, h * .02), h * R(.15, .27), R(-.12, .12));
    RIMS[key] = c; return rim(w, h);
  }
  /* a burnt card: a cold brand, then frost fire along its lower edge */
  function brand(r) { const c = mid(r), w = wide(r); ring(c, w * 2.3, 940, 'frost', { emb: 'c_void', from: 1.7 }); later(() => { for (const d of [-.3, .05, .34]) art('blaze', C(c.x + w * d, r.bottom + 4), w * rnd(.66, .9), 900, 'frost', { fps: 15, ph: rnd(0, 11) | 0, ay: 1, sy: 1.25, grow1: .25, fin: .05, fout: .4 }); }, 260); }
  /* a plain ripple in one color (a buff, a small change on a card) */
  function ripple(r, col, size) { const c = mid(r), d = Math.max(r.width, r.height) * (size || 1); art('halo', c, d * 1.9, 420, col, { add: true, a: .7, fin: 0, fout: .8 }); art('hoop', c, d * 1.35, 560, col, { w0: d * .35, fin: 0, fout: .7 }); }

  /* ---------------------------------------------------------------- champion model attacks */
  const FIGHT = {
    charm(a, t, r) { pAdd({ shape: 'glyph', ch: '♥', x: a.x, y: a.y, path: [a, C((a.x + t.x) / 2, Math.min(a.y, t.y) - 40), t], ease: k => k, size: 30, life: 520, color: '#ff6fb5', hold: 8, keep: true, end: () => { ring(t, wide(r) * 2.1, 900, '#ff6fb5', { emb: 'c_moon' }); art('halo', t, wide(r) * 3.4, 500, '#ff6fb5', { add: true, fin: 0, fout: .8 }); bits('heart', t, '#ff8cc6', 7, { up: true, speed: 5, g: .02 }); } }); for (let i = 0; i < 7; i++) pAdd({ x: a.x, y: a.y, path: [a, C((a.x + t.x) / 2, Math.min(a.y, t.y) - 40), t], ease: k => k, leaf: 'petal', rot: rnd(0, 6), vr: .1, size: rnd(3, 5), life: 520, delay: i * 35, color: '#fff', pal: V.pal('#ff6fb5'), hold: 6 }); },
    rocket(a, t, r) { art('comet', a, 92, 620, 'fire', { path: [a, C((a.x + t.x) / 2, Math.min(a.y, t.y) - 110), t], ease: k => k < .5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2, along: true, dir0: -1, ay: .82, fps: 20, fin: 0, fout: 0, halo: 1.7, end: () => { blow(r, 'fire', 1.5); art('cracks', foot(r), wide(r) * 3.4, 1000, 'fire', { sy: .56, fin: 0, fout: .5 }); pShake(8); } }); for (let i = 0; i < 9 * lite(); i++) pAdd({ shape: 'smoke', x: a.x, y: a.y, path: [a, C((a.x + t.x) / 2, Math.min(a.y, t.y) - 110), t], ease: k => (k = Math.max(0, k - .12)) < .5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2, size: rnd(8, 13), life: 620, delay: i * 34, color: '#8a8690', a: .7 }); },
    tempest(a, t, r) { art('tornado', a, Math.max(90, wide(r) * 1.7), 560, 'wind', { path: [a, C((a.x + t.x) / 2, (a.y + t.y) / 2), t], ease: k => k, fps: 18, ay: .92, fin: .1, fout: .05, end: () => { art('tornado', C(t.x, foot(r).y), wide(r) * 2.4, 620, 'wind', { fps: 18, ay: 1, grow1: .1, fin: 0 }); art('shock', foot(r), wide(r) * 3, 560, 'wind', { fin: 0 }); bits('leaf', t, 'nature', 6, { up: true, speed: 8 }); } }); },
    strike(a, t, r) { SPELL.execute({ e: { c: -1 }, L: { A: '#ffd24a', B: '#fff5cc', el: 'holy' }, tg: [r], center: t, from: a }); pStun(r); },
    guillotine(a, t, r) { const w = wide(r); art('axe', C(t.x + w * .8, t.y + w * .6), w * 2.7, 620, 'steel', { hp: 'blood', ax: .62, ay: .92, fin: .12, fout: .3, swing: [1.7, -.3, .30], halo: 1.2 }); later(() => { art('slash', t, w * 4.2, 340, 'blood', { rot: 1.25, ay: .36, fin: 0, fout: 0, span: 1.05 }); blow(r, 'blood', 1.15); art('cracks', foot(r), w * 3.2, 900, 'blood', { sy: .56, fin: 0, fout: .5 }); pShake(8); }, 190); },
    cut(a, t, r, c) { const p = c ? skin((c.dom || [])[0] || 'Colorless', c.name) : 'gold'; art('slash', t, wide(r) * 3.4, 320, p, { rot: rnd(-.9, .9), ay: .36, fin: 0, fout: 0, span: 1.05 }); pSparks(t, p, 9, { speed: 6, g: .12 }); },
  };
  const ok = () => !!S && V.on() && !RM();
  return { use, ok, powered, might, cost, rank, skin, tone, size: w => w * KP, rim, brand, ripple, art, ring, hit, blow, arrive, death, wound, clash, claim, power, gate, landed: (...a) => powered(1, () => landed(...a)), voidPit: (...a) => powered(1, () => voidPit(...a)), voidBurst: (...a) => powered(1, () => voidBurst(...a)), burrow, SPELL, FIGHT, bits, strike };
})();
