/* 3D champions: animated models standing on champion cards that are on a battlefield.
   Loaded by app.js only when such a champion is on the board and "3D champions" is on in Settings.
   One transparent full-screen canvas sits over the board; each model follows its card's spot on screen. */
import * as T from './vendor/three-lite.js';
import * as F from './figs.js';

const st = { r: null, scene: null, cam: null, cv: null, insts: new Map(), tpl: new Map(), raf: 0, last: 0, w: 0, h: 0 };
const PHONE = () => innerWidth < 700;
const MAX = () => (PHONE() ? 6 : 12);

function ensure() {
  if (st.r) { if (!st.cv.isConnected) document.body.appendChild(st.cv); return true; }
  let r;
  try { r = new T.WebGLRenderer({ alpha: true, antialias: !PHONE(), powerPreference: 'low-power' }); } catch (e) { console.warn('3D off: no WebGL', e); st.err = 'no WebGL'; return false; }
  r.setClearColor(0x000000, 0);
  r.outputColorSpace = T.SRGBColorSpace;
  st.r = r; st.cv = r.domElement; st.cv.className = 'm3d'; st.cv.setAttribute('aria-hidden', 'true');
  document.body.appendChild(st.cv);
  st.scene = new T.Scene();
  st.scene.add(new T.HemisphereLight(0xffffff, 0x445566, 2.2));
  const key = new T.DirectionalLight(0xffffff, 2.4); key.position.set(-0.4, 0.8, 1); st.scene.add(key);
  const rim = new T.DirectionalLight(0x9fd8ff, 1.2); rim.position.set(0.6, 0.3, -1); st.scene.add(rim);
  st.cam = new T.OrthographicCamera(0, 1, 0, -1, -5000, 5000);
  size(); addEventListener('resize', size);
  return true;
}
function size() {
  if (!st.r) return;
  st.w = innerWidth; st.h = innerHeight;
  st.r.setPixelRatio(Math.min(devicePixelRatio || 1, PHONE() ? 1.25 : 1.75));
  st.r.setSize(st.w, st.h, false);
  Object.assign(st.cam, { left: 0, right: st.w, top: 0, bottom: -st.h }); st.cam.updateProjectionMatrix();
}

function load(url) {
  if (!st.tpl.has(url)) st.tpl.set(url, new Promise(res => {
    new T.GLTFLoader().load(url, g => {
      g.scene.updateMatrixWorld(true);
      const box = new T.Box3().setFromObject(g.scene, true), sz = box.getSize(new T.Vector3()), c = box.getCenter(new T.Vector3());
      g.fit = { h: sz.y || 1, x: c.x, z: c.z, y: box.min.y };
      res(g);
    }, undefined, e => { console.warn('3D model failed to load', url, e); st.err = 'load ' + url + ' ' + (e && e.message || e); res(null); });
  }));
  return st.tpl.get(url);
}

// the first clip whose name contains one of the wanted words, else the first matching the fallback pattern
function pick(clips, want, fallback) {
  const lc = clips.map(c => c.name.toLowerCase());
  for (const w of want || []) { const i = lc.findIndex(n => n.includes(w.toLowerCase())); if (i >= 0) return clips[i]; }
  if (fallback) { const i = lc.findIndex(n => fallback.test(n)); if (i >= 0) return clips[i]; }
  return null;
}

function build(inst, g) {
  const obj = T.cloneSkinned(g.scene);
  obj.traverse(o => { o.frustumCulled = false; if (o.material) o.material = Array.isArray(o.material) ? o.material.map(m => m.clone()) : o.material.clone(); });
  obj.position.set(-g.fit.x, -g.fit.y, -g.fit.z);
  const grp = new T.Group(); grp.add(obj);
  const spin = new T.Group(); spin.add(grp); // spin: turns toward a target; grp: tilt and the procedural moves
  st.scene.add(spin);
  const mixer = new T.AnimationMixer(obj), a = inst.spec;
  const clips = {
    idle: pick(g.animations, a.idle, /idle/),
    atk: pick(g.animations, a.atk, /spell|attack/),
    die: pick(g.animations, a.die, /death|die/),
  };
  Object.assign(inst, { obj, grp, spin, mixer, clips, h0: g.fit.h, born: performance.now() });
  if (clips.idle) { inst.idle = mixer.clipAction(clips.idle); inst.idle.play(); }
  grp.rotation.x = 0.18; // lean back a little, so the table reads as seen from above
  if (inst.queued) { const q = inst.queued; inst.queued = null; q(); }
}

// one of our own low-poly fighters (figs.js): no file to load, its moves are done in code
// a round game-piece base under the figure, in the seat's color, plus the Empower aura (a glowing ring and a soft column)
function pieceBase(inst) {
  const g = new T.Group(), seat = inst.mine ? 0x1d7f72 : 0xa83a36;
  const sm = (c, o = {}) => new T.MeshStandardMaterial({ color: c, roughness: o.r ?? .45, metalness: o.m ?? .35, flatShading: !!o.f, emissive: o.e || 0, emissiveIntensity: o.ei ?? 1 });
  const foot = new T.Mesh(new T.CylinderGeometry(.66, .74, .1, 28), sm(0x1a1f22, { r: .6, m: .2 })); foot.position.y = -.17;
  const body = new T.Mesh(new T.CylinderGeometry(.6, .66, .14, 28), sm(seat)); body.position.y = -.07;
  const rim = new T.Mesh(new T.TorusGeometry(.6, .025, 6, 32), sm(0xd8b25a, { m: .8, r: .3 })); rim.rotation.x = Math.PI / 2; rim.position.y = 0;
  const top = new T.Mesh(new T.CylinderGeometry(.58, .58, .012, 28), sm(0x2a3236, { r: .8, m: .1 })); top.position.y = -.002;
  g.add(foot, body, rim, top);
  const add = c => new T.MeshStandardMaterial({ color: 0x000000, emissive: c, emissiveIntensity: 1.6, transparent: true, opacity: .8, blending: 2 /* additive */, depthWrite: false, side: 2 /* both sides */ });
  const ring = new T.Mesh(new T.TorusGeometry(.72, .05, 6, 40), add(0xffffff)); ring.rotation.x = Math.PI / 2; ring.position.y = .02;
  const ring2 = new T.Mesh(new T.TorusGeometry(.56, .03, 6, 40), add(0xffffff)); ring2.rotation.x = Math.PI / 2; ring2.position.y = .5;
  const col = new T.Mesh(new T.CylinderGeometry(.62, .74, 2.1, 28, 1, true), add(0xffffff)); col.position.y = 1.02; col.material.opacity = .14;
  const aura = new T.Group(); aura.add(ring, ring2, col); aura.visible = false; g.add(aura);
  inst.aura = { g: aura, ring, ring2, col };
  return g;
}
function setAura(inst) {
  const a = inst.aura; if (!a) return;
  a.g.visible = !!inst.emp;
  if (inst.emp) { const c = new T.Color(inst.col || '#ffd76a'); for (const m of [a.ring, a.ring2, a.col]) m.material.emissive.copy(c); }
}

function buildFig(inst) {
  const f = F.make(inst.spec.fig, inst.spec.pal);
  const grp = new T.Group(); grp.add(f.root, pieceBase(inst));
  const spin = new T.Group(); spin.add(grp); st.scene.add(spin);
  Object.assign(inst, { fig: f, obj: grp, grp, spin, clips: {}, h0: f.h + .27, born: performance.now() });
  setAura(inst);
  grp.rotation.x = 0.18;
  if (inst.queued) { const q = inst.queued; inst.queued = null; q(); }
}

function fade(inst, ms, done) {
  const t0 = performance.now(), mats = [];
  inst.obj.traverse(o => { if (o.material) for (const m of [].concat(o.material)) { m.transparent = true; mats.push([m, m.opacity]); } });
  inst.fading = () => { const k = Math.min(1, (performance.now() - t0) / ms); for (const [m, o0] of mats) m.opacity = o0 * (1 - k); if (k >= 1) { inst.fading = null; done(); } };
}
function drop(inst) {
  st.insts.delete(inst.uid);
  if (inst.spin) st.scene.remove(inst.spin);
  if (inst.mixer) inst.mixer.stopAllAction();
  if (inst.fig) inst.obj.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
}

/* the champions that should be standing on the board now: [{ uid, url, spec }] */
export function sync(list) {
  if (!ensure()) return false; // no WebGL here: app.js turns 3D off for this visit
  const want = new Set(list.map(x => String(x.uid)));
  for (const inst of [...st.insts.values()]) if (!want.has(inst.uid) && !inst.dying && !inst.leaving) {
    inst.leaving = true; // moved off the battlefield without dying: shrink away
    if (inst.obj) fade(inst, 260, () => drop(inst)); else drop(inst);
  }
  for (const x of list) {
    const uid = String(x.uid); let inst = st.insts.get(uid);
    if (inst && inst.leaving && !inst.dying) { drop(inst); inst = null; } // came back before it finished leaving
    if (inst) { if (inst.emp !== !!x.emp || inst.col !== x.col) { inst.emp = !!x.emp; inst.col = x.col; setAura(inst); } continue; }
    if (st.insts.size >= MAX()) continue;
    inst = { uid, spec: x.spec, mine: !!x.mine, emp: !!x.emp, col: x.col };
    st.insts.set(uid, inst);
    if (x.spec && x.spec.fig) { buildFig(inst); continue; }
    load(x.url).then(g => { if (st.insts.get(uid) !== inst) return; if (!g) { drop(inst); return; } build(inst, g); kick(); });
  }
  kick();
}

/* a fight begins: play the champion's ability, turned toward the point it hits. Calls hit() at the moment it lands */
export function attack(uid, target, hit) {
  const inst = st.insts.get(String(uid)); if (!inst || inst.dying) return false;
  const go = () => {
    const r = cardRect(inst); if (!r) { hit && hit(); return; }
    const dx = target ? target.x - (r.left + r.width / 2) : 0;
    inst.turn = { to: Math.max(-1, Math.min(1, dx / 120)) * 0.75, t0: performance.now() };
    if (inst.fig) {
      const ms = F.ATK_MS[inst.fig.kind] || 850; inst.atk = { t0: performance.now() };
      setTimeout(() => hit && hit(), ms * 0.45);
      setTimeout(() => { inst.atk = null; if (!inst.dying) inst.turn = { to: 0, t0: performance.now() }; }, ms + 120);
    } else if (inst.clips.atk) {
      const act = inst.mixer.clipAction(inst.clips.atk); act.reset(); act.setLoop(T.LoopOnce, 1); act.clampWhenFinished = false;
      if (inst.idle) { act.crossFadeFrom(inst.idle, 0.15, false); }
      act.play();
      const dur = inst.clips.atk.duration * 1000;
      setTimeout(() => hit && hit(), Math.min(900, dur * 0.45));
      setTimeout(() => { if (inst.dying || !inst.idle) return; inst.idle.reset().play(); inst.idle.crossFadeFrom(act, 0.25, false); inst.turn = { to: 0, t0: performance.now() }; }, Math.max(300, dur - 200));
    } else { // no ability clip: a quick lunge toward the target
      inst.lunge = { t0: performance.now(), dx: Math.sign(dx) || 0 };
      setTimeout(() => hit && hit(), 260);
      setTimeout(() => { inst.turn = { to: 0, t0: performance.now() }; }, 700);
    }
    kick();
  };
  if (inst.obj) go(); else inst.queued = go;
  return true;
}

/* the champion's card died: play its death where the card last stood, then fade it out */
export function die(uid, rect) {
  const inst = st.insts.get(String(uid)); if (!inst) return false;
  inst.dying = true; if (rect) inst.last = rect;
  const go = () => {
    let ms = 900;
    if (inst.fig) { inst.atk = null; inst.dieT = performance.now(); ms = 1150; }
    else if (inst.clips.die) {
      const act = inst.mixer.clipAction(inst.clips.die); act.reset(); act.setLoop(T.LoopOnce, 1); act.clampWhenFinished = true;
      if (inst.idle) act.crossFadeFrom(inst.idle, 0.12, false);
      act.play(); ms = Math.min(2600, inst.clips.die.duration * 1000);
    } else inst.topple = performance.now(); // no death clip: it falls over
    setTimeout(() => fade(inst, 450, () => drop(inst)), ms);
    kick();
  };
  if (inst.obj) go(); else drop(inst);
  return true;
}

export function stat() { let built = 0, err = 0; for (const i of st.insts.values()) { if (i.obj) built++; } return { gl: !!st.r, n: st.insts.size, built, raf: !!st.raf, w: st.w, h: st.h, err: st.err || '' }; }
export function built(uid) { const i = st.insts.get(String(uid)); return !!(i && i.obj && !i.dying && !i.leaving); }
export function has(uid) { const i = st.insts.get(String(uid)); return !!(i && !i.dying && !i.leaving); }
export function clear() { for (const inst of [...st.insts.values()]) drop(inst); if (st.r) { st.r.clear(); } }

function cardRect(inst) {
  const el = document.querySelector(`#app .cd[data-u="${inst.uid}"]`);
  if (el) { const r = el.getBoundingClientRect(); if (r.width) { inst.last = r; return r; } }
  return inst.dying || inst.leaving ? inst.last : null;
}

function kick() { if (!st.raf && st.insts.size) { st.last = performance.now(); st.raf = requestAnimationFrame(frame); } }
function frame(now) {
  st.raf = 0;
  if (PHONE() && now - st.last < 30 && !document.hidden) { st.raf = requestAnimationFrame(frame); return; } // about 30 frames a second on phones, to save battery
  if (!document.querySelector('#app .bf')) { clear(); return; } // left the game screen
  const dt = Math.min(0.05, (now - st.last) / 1000); st.last = now;
  for (const inst of [...st.insts.values()]) {
    if (!inst.obj) continue;
    const r = cardRect(inst);
    if (!r) { if (!inst.dying) drop(inst); continue; }
    const ent = Math.min(1, (now - inst.born) / 380), pop = 0.15 + 0.85 * (1 - Math.pow(1 - ent, 3)); // grows in when it arrives
    const hpx = inst.fig ? r.height * 0.86 : r.height * (inst.spec.h || 1.05); // a figure on its base fills most of its (hidden) card
    inst.spin.position.set(r.left + r.width / 2, -(r.top + r.height * (inst.fig ? 0.8 : 0.66)), 0);
    inst.spin.scale.setScalar(hpx / inst.h0 * pop);
    if (inst.turn) { const k = Math.min(1, (now - inst.turn.t0) / 180); inst.spin.rotation.y += (inst.turn.to - inst.spin.rotation.y) * k; }
    if (inst.lunge) { const k = (now - inst.lunge.t0) / 520; if (k >= 1) { inst.lunge = null; inst.grp.position.set(0, 0, 0); } else { const s = Math.sin(Math.PI * k); inst.grp.position.set(inst.lunge.dx * s * inst.h0 * 0.35, s * inst.h0 * 0.08, s * inst.h0 * 0.3); } }
    if (inst.topple) { const k = Math.min(1, (now - inst.topple) / 700); inst.grp.rotation.z = -k * k * 1.45; inst.grp.position.y = -k * inst.h0 * 0.1; }
    if (inst.fig) F.pose(inst.fig, now, inst.atk, inst.dieT);
    else inst.mixer.update(dt);
    if (inst.aura && inst.aura.g.visible) { const t = now / 1000, a = inst.aura; a.ring.rotation.z = t * 1.6; a.ring.scale.setScalar(1 + Math.sin(t * 3.2) * .05); a.ring.material.opacity = .65 + Math.sin(t * 3.2) * .25; a.ring2.position.y = .15 + ((t * .55) % 1) * 1.9; a.ring2.material.opacity = .7 * (1 - ((t * .55) % 1)); a.col.material.opacity = .1 + Math.sin(t * 2.4) * .05; }
    if (inst.fading) inst.fading();
  }
  st.r.render(st.scene, st.cam);
  if (st.insts.size) st.raf = requestAnimationFrame(frame);
  else st.r.clear();
}
