window.addEventListener('beforeunload', e => e.stopImmediatePropagation(), true);
(() => {
  const P = performance, rn = P.now.bind(P), D = Date, dn = Date.now.bind(Date), rST = window.setTimeout.bind(window), rCT = window.clearTimeout.bind(window), rSI = window.setInterval.bind(window), rCI = window.clearInterval.bind(window), rRA = window.requestAnimationFrame.bind(window), rCA = window.cancelAnimationFrame.bind(window);
  let v = null, q = [], ra = [], id = 1e6, d0 = 0; const wt = () => v === null ? rn() : v;
  P.now = wt; Date.now = () => v === null ? dn() : Math.round(d0 + v);
  window.setTimeout = (f, ms, ...a) => { if (v === null) return rST(f, ms, ...a); q.push({ id: ++id, t: v + (+ms || 0), f: () => f(...a) }); return id; };
  window.clearTimeout = i => { if (i > 1e6) q = q.filter(x => x.id !== i); else rCT(i); };
  window.setInterval = (f, ms, ...a) => { if (v === null) return rSI(f, ms, ...a); const e = { id: ++id, t: v + ms, every: ms, f: () => f(...a) }; q.push(e); return id; };
  window.clearInterval = i => { if (i > 1e6) q = q.filter(x => x.id !== i); else rCI(i); };
  window.requestAnimationFrame = f => { if (v === null) return rRA(t => f(performance.now())); ra.push({ id: ++id, f }); return id; };
  window.cancelAnimationFrame = i => { if (i > 1e6) ra = ra.filter(x => x.id !== i); else rCA(i); };
  window.__now = rn; window.__real = ms => new Promise(r => rST(r, ms)); window.__freeze = () => { v = rn(); d0 = dn() - v; sync(); };
  const seen = new WeakMap();
  const sync = () => { for (const a of document.getAnimations()) { let s = seen.get(a); if (!s) { const c = +(a.currentTime || 0); s = { t: v, c }; seen.set(a, s); try { a.pause(); } catch (e) {} } const e = a.effect && a.effect.getComputedTiming().endTime, c = s.c + (v - s.t) * (a.playbackRate || 1); if (isFinite(e) && c >= e) { try { a.finish(); } catch (er) {} } else a.currentTime = c; } };
  window.__step = ms => { v += ms; for (let g = 0; g < 200; g++) { const due = q.filter(x => x.t <= v).sort((a, b) => a.t - b.t)[0]; if (!due) break; if (due.every) due.t += due.every; else q = q.filter(x => x !== due); try { due.f(); } catch (e) { console.error(e); } } const r = ra; ra = []; for (const x of r) { try { x.f(v); } catch (e) { console.error(e); } } sync(); };
})();
// helpers that run inside the page
window.stage = (o) => {
  const R = __rift, L = RB.cards().filter(c => c.type === 'L'); o = o || {}; const S = R.S; if (o.layout) S.layout = o.layout; if (o.homes) { S.home = o.homes; }
  const seeds = o.legends || [0, 3]; R.startGame([RB.buildStarter(L[seeds[0]].i, 1), RB.buildStarter(L[seeds[1]].i, 2)], ['You', 'Bot'], [false, false], 'duel', { first: 0 });
  const G = S.G; for (let k = 0; k < 6 && G.phase !== 'main'; k++) { try { R.doAct({ t: 'answer', uids: [] }); } catch (e) {} } S.mode = 'bot'; S.me = 0; S.view = 'game';
  const by = n => RB.cards().find(c => c.name === n && c.type !== 'L') || RB.cards().find(c => c.name === n);
  const put = (n, zone, pi, bf) => { const q = G.P[pi], u = q.deck.pop(), x = G.O[u], c = typeof n === 'string' ? by(n) : n; x.c = c.i; x.own = x.ctl = pi; x.exh = false; x.zone = zone; if (zone === 'bf') { x.bf = bf; G.bfs[bf].ctrl = pi; } if (zone === 'hand') q.hand.push(u); return u; };
  window.G = G; window.put = put; const units = RB.cards().filter(c => c.type === 'U' && c.sup !== 'Token' && c.img && !(c.tags || []).includes('Dragon') && c.m >= 2 && c.m <= 6);
  G.P.forEach(p => { p.hand.length = 0; }); const U = window.U = {}; U.a = put(units[10], 'base', 0); U.b = put(units[57], 'bf', 0, 0); U.c = put(units[90], 'bf', 0, 0); U.d = put(units[140], 'bf', 1, 1); U.e = put(units[33], 'bf', 1, 1); U.f = put(units[70], 'base', 1);
  for (let i = 0; i < 4; i++) put(units[20 + i * 31], 'hand', 0); for (let i = 0; i < 4; i++) put(units[25 + i * 23], 'hand', 1);
  const rc = d => RB.cards().find(c => c.type === 'R' && c.dom[0] === d).i; G.P.forEach((p, i) => { p.runes = ['Fury', 'Calm', 'Mind', 'Body', 'Chaos', 'Order'].slice(0, 6).map(d => ({ c: rc(d), exh: false })); });
  G.phase = 'main'; G.turn = 0; G.pend = null; R.renderGame(); return G.phase;
};
window.playCard = (n, zone, pi, bf) => { const u = put(n, 'hand', pi); __rift.renderGame(); return u; };
window.landCard = (u, zone, bf, kind) => { const o = G.O[u], p = G.P[o.own]; p.hand.splice(p.hand.indexOf(u), 1); o.zone = zone; if (zone === 'bf') o.bf = bf; if (kind) { G.vfx = G.vfx || []; G.vfxN = (G.vfxN || 0) + 1; G.vfx.push({ id: G.vfxN, k: kind, uid: u, by: o.own }); } __rift.renderGame(); };
window.cast = (n, tg, by) => { const c = RB.cards().find(c => c.name === n); __rift.spellFx({ k: 'spell', by: by || 0, c: c.i, op: ((c.fx.play || [])[0] || {}).op, n: ((c.fx.play || [])[0] || {}).n, tg: tg || [] }, null); };

{ const ce = console.error.bind(console); console.error = (...a) => { ce(...a); if (a.some(v => /WebGL|3D off|3D renderer/.test(String(v)))) return; try { const x = parent.document.getElementById('st'); x.textContent = 'ERR ' + a.map(v => v && v.stack ? v.stack.split('\n').slice(0, 3).join(' ') : v).join(' ').slice(0, 400); x.style.opacity = 1; } catch (e) {} }; const cw = console.warn.bind(console); console.warn = (...a) => { cw(...a); if (a.some(v => v && v.stack)) console.error(...a); }; }
let __seed = 7; window.__reseed = n => { __seed = n; Math.random = () => { __seed = (__seed * 1664525 + 1013904223) >>> 0; return __seed / 4294967296; }; };
const uidBf = (i, me) => Object.values(G.O).filter(o => o.zone === 'bf' && o.bf === i && o.ctl === me).map(o => o.uid);
const ev = (e) => { G.vfxN = (G.vfxN || 0) + 1; G.vfx = (G.vfx || []).concat([Object.assign({ id: G.vfxN }, e)]).slice(-12); };
const nameC = n => RB.cards().find(c => c.name === n);
const say = (t, pi) => { const l = Object.assign({}, G.log[G.log.length - 1] || {}, { t, pi }); G.log.push(l); };
const kill = u => { const o = G.O[u], p = G.P[o.own]; o.zone = 'trash'; delete o.bf; (p.trash = p.trash || []).push(u); };
const SC = {
  drop: { setup: a => { window.eu = playCard(a.card || 'Elder Dragon', 'hand', 0); }, go: a => { const c = nameC(a.card || 'Elder Dragon'); landCard(eu, a.base ? 'base' : 'bf', +(a.bf || 0), c.fx.statics.some(s => s.k === 'anyDmgKills') ? 'elder' : (c.tags || []).includes('Dragon') ? 'dragon' : null); } },
  spell: { setup: a => {}, go: a => { const m = a.many ? uidBf(1, 1).concat(uidBf(0, 0)) : a.none ? [] : [U.d]; cast(a.card, m, +(a.by || 0)); } },
  arrive: { setup: a => { window.eu = playCard(a.card, 'hand', 0); }, go: a => landCard(eu, a.base ? 'base' : 'bf', 0) },
  die: { go: a => { kill(U.d); if (a.many) { kill(U.e); kill(U.b); } __rift.renderGame(); } },
  dmg: { go: a => { G.O[U.d].dmg = 2; G.O[U.e].dmg = 1; __rift.renderGame(); } },
  emp: { go: a => { G.O[U.b].emp = true; __rift.renderGame(); } },
  clash: { setup: a => { put(units0(3), 'bf', 0, 1); put(units0(8), 'bf', 0, 1); __rift.renderGame(); }, go: a => { ev({ k: 'clash', bf: 1, att: 0, fighters: uidBf(1, 0).concat(uidBf(1, 1)) }); __rift.renderGame(); } },
  fight: { go: a => { ev({ k: 'fight', a: U.b, b: U.d, by: 0 }); __rift.renderGame(); } },
  strike: { go: a => { ev({ k: 'strike', by: 0, from: U.b, tg: [U.d, U.e] }); __rift.renderGame(); } },
  burn: { go: a => { ev({ k: 'burn', uid: U.d, c: G.O[U.d].c, by: 1 }); __rift.renderGame(); } },
  save: { go: a => { ev({ k: a.k || 'save', uid: U.b, by: 0 }); __rift.renderGame(); } },
conq: { go: a => { const q = +(a.by || 0), b = q ? 0 : 1, n = RB.card(G.bfs[b].c).name; G.P[q].pts = (G.P[q].pts || 0) + 1; G.bfs[b].ctrl = q; say(`${q ? 'Bot' : 'You'} conquers ${n}.`, q); __rift.renderGame(); } },
  hold: { go: a => { const n = RB.card(G.bfs[0].c).name; say(`You holds ${n}.`, 0); __rift.renderGame(); } },
  combat: { setup: a => { put(units0(3), 'bf', 0, 1); put(units0(8), 'bf', 0, 1); __rift.renderGame(); }, go: a => { say(a.card || `Combat at ${RB.card(G.bfs[1].c).name}.`, 0); __rift.renderGame(); } },
ability: { go: a => { const q = u => document.querySelector(`#app .cd[data-u="${u}"]`).getBoundingClientRect(), r = q(U.b); __rift.abilityFx(a.card, { x: r.left + r.width / 2, y: r.top }, q(U.d)); } },
  baron: { setup: a => { window.eu = playCard('Baron Nashor', 'hand', 0); }, go: a => { G.bfs.push({ c: RB.cards().findIndex(c => c.name === 'Baron Pit'), owner: -1, ctrl: 0, token: true }); landCard(eu, 'bf', 2); } },
  tok: { setup: a => { window.eu = playCard(a.card || 'Recruit', 'hand', 0); }, go: a => landCard(eu, 'base', 0) },
  win: { go: a => { __rift.S.fw || 0; } },
  still: { go: a => {} },
};
const units0 = n => RB.cards().filter(c => c.type === 'U' && c.sup !== 'Token' && c.img && !(c.tags || []).includes('Dragon') && c.m >= 2 && c.m <= 6)[n * 9];
window.__run = async a => {
  __reseed(+(a.seed || 7)); 
  if (a.home) __rift.S.home = a.home; if (a.theme) RiftTheme.apply('#' + a.theme, false);
  stage({ layout: a.layout, legends: a.leg ? a.leg.split(',').map(Number) : null }); const sc = SC[a.s];
  if (sc.setup) sc.setup(a); if (a.old !== '1') for (const g of ['core', 'arms', 'rise'].concat(a.s === 'drop' ? ['storm', RiftVFX.build(a.card || 'Elder Dragon')] : a.s === 'baron' ? ['storm'] : [])) await RiftVFX.load(g);
  await new Promise(r => setTimeout(r, 1500)); document.querySelectorAll('.toast,.turnban').forEach(x => x.remove()); __freeze(); __reseed(+(a.seed || 7)); window.__t = -1; window.__a = a;
};
window.__to = async t => { const dt = 1000 / 30; if (__t < 0) { __step(dt); __step(dt); SC[__a.s].go(__a); __t = 0; await __real(__a.s === 'drop' ? 400 : 60); } let k = Math.round((t - __t) / dt), n = 0; window.__cost = window.__cost || []; while (k-- > 0) { const q0 = __now(); __step(dt); __cost.push(__now() - q0); __t += dt; if (++n % 4 === 0) await __real(0); } await __real(30); };
