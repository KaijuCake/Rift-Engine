/* The battlefield champions and score lane share a transparent WebGL overlay.
   The module loads when the board first needs a 3D piece. */
import * as T from './vendor/three-lite.js';
import { MeshoptDecoder } from './vendor/meshopt_decoder.mjs';

const st = { r: null, scene: null, cam: null, cv: null, insts: new Map(), score: new Map(), tpl: new Map(), raf: 0, last: 0, w: 0, h: 0 };
const PHONE = () => innerWidth < 700;
const MAX = () => (PHONE() ? 6 : 12);
const TEMPLATE_LIMIT = 24;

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
  let template = st.tpl.get(url);
  if (template) st.tpl.delete(url); // Refresh the cached template's position.
  else template = new Promise(res => {
    new T.GLTFLoader().setMeshoptDecoder(MeshoptDecoder).load(url, g => {
      g.scene.updateMatrixWorld(true);
      const box = new T.Box3().setFromObject(g.scene, true), sz = box.getSize(new T.Vector3()), c = box.getCenter(new T.Vector3());
      g.fit = { h: sz.y || 1, w: sz.x, d: sz.z, x: c.x, z: c.z, y: box.min.y };
      res(g);
    }, undefined, e => { console.warn('3D model failed to load', url, e); st.err = 'load ' + url + ' ' + (e && e.message || e); res(null); });
  });
  st.tpl.set(url, template);
  trimTemplates();
  return template;
}

function trimTemplates() {
  if (st.tpl.size <= TEMPLATE_LIMIT) return;
  const active = new Set([...st.insts.values()].map(inst => inst.url));
  for (const [url, pending] of st.tpl) {
    if (st.tpl.size <= TEMPLATE_LIMIT) break;
    if (active.has(url) || url.startsWith('models/score/')) continue;
    st.tpl.delete(url);
    pending.then(g => {
      if (!g) return;
      const resources = new Set(), images = new Set();
      g.scene.traverse(o => {
        if (o.geometry) resources.add(o.geometry);
        for (const m of [].concat(o.material || [])) {
          resources.add(m);
          for (const texture of Object.values(m)) if (texture?.isTexture) {
            resources.add(texture);
            if (texture.source.data?.close) images.add(texture.source.data);
          }
        }
      });
      for (const resource of resources) resource.dispose();
      for (const img of images) img.close();
    });
  }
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
  Object.assign(inst, { obj, grp, spin, mixer, clips, h0: g.fit.h, w0: g.fit.w, born: performance.now() });
  if (clips.idle) { inst.idle = mixer.clipAction(clips.idle); inst.idle.play(); }
  grp.rotation.x = 0.18; // lean back a little, so the table reads as seen from above
  if (inst.queued) { const q = inst.queued; inst.queued = null; q(); }
}

function fade(inst, ms, done) {
  const t0 = performance.now(), mats = [];
  inst.obj.traverse(o => { if (o.material) for (const m of [].concat(o.material)) { m.transparent = true; mats.push([m, m.opacity]); } });
  inst.fading = () => { const k = Math.min(1, (performance.now() - t0) / ms); for (const [m, o0] of mats) m.opacity = o0 * (1 - k); if (k >= 1) { inst.fading = null; done(); } };
}
function drop(inst) {
  if (st.insts.get(inst.uid) !== inst) return;
  st.insts.delete(inst.uid);
  if (inst.spin) st.scene.remove(inst.spin);
  if (inst.mixer) { inst.mixer.stopAllAction(); inst.mixer.uncacheRoot(inst.obj); }
  if (inst.obj) inst.obj.traverse(o => {
    if (o.material) for (const m of [].concat(o.material)) m.dispose();
    if (o.isSkinnedMesh) o.skeleton.dispose();
  });
  trimTemplates();
}

/* the champions that should be standing on the board now: [{ uid, url, spec }] */
export function sync(list) {
  if (!list.length && !st.r) return;
  if (!ensure()) return false; // no WebGL here: app.js turns 3D off for this visit
  const want = new Set(list.map(x => String(x.uid)));
  for (const inst of [...st.insts.values()]) if (!want.has(inst.uid) && !inst.dying && !inst.leaving) {
    inst.leaving = true; // moved off the battlefield without dying: shrink away
    if (inst.obj) fade(inst, 260, () => drop(inst)); else drop(inst);
  }
  for (const x of list) {
    const uid = String(x.uid); let inst = st.insts.get(uid);
    if (inst && (inst.url !== x.url || (inst.leaving && !inst.dying))) { drop(inst); inst = null; }
    if (inst || st.insts.size >= MAX()) continue;
    inst = { uid, url: x.url, spec: x.spec };
    st.insts.set(uid, inst);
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
    if (inst.clips.atk) {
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
    if (inst.clips.die) {
      const act = inst.mixer.clipAction(inst.clips.die); act.reset(); act.setLoop(T.LoopOnce, 1); act.clampWhenFinished = true;
      if (inst.idle) act.crossFadeFrom(inst.idle, 0.12, false);
      act.play(); ms = Math.min(2600, inst.clips.die.duration * 1000);
    } else inst.topple = performance.now(); // no death clip: it falls over
    setTimeout(() => { if (st.insts.get(inst.uid) === inst) fade(inst, 450, () => drop(inst)); }, ms);
    kick();
  };
  if (inst.obj) go(); else drop(inst);
  return true;
}

export function stat() {
  const built = [...st.insts.values()].filter(i => i.obj).length;
  const score = [...st.score.values()].filter(i => i.model).length;
  return { gl: !!st.r, n: st.insts.size, built, score, raf: !!st.raf, w: st.w, h: st.h, err: st.err || '' };
}
export function has(uid) { const i = st.insts.get(String(uid)); return !!(i && !i.dying && !i.leaving); }
export function clearChampions() { for (const inst of st.insts.values()) drop(inst); }
export function clear() { clearChampions(); setScorePieces([]); if (st.r) st.r.clear(); }

export function setScorePieces(elements) {
  if (elements.length && !ensure()) return false;
  const wanted = new Set(elements);
  for (const [el, piece] of st.score) {
    if (wanted.has(el)) continue;
    el.classList.remove('rendered');
    if (piece.model) {
      st.scene.remove(piece.model);
      if (piece.mixer) { piece.mixer.stopAllAction(); piece.mixer.uncacheRoot(piece.obj); }
      piece.obj.traverse(o => { if (o.isSkinnedMesh) o.skeleton.dispose(); });
    }
    st.score.delete(el);
  }
  for (const el of wanted) {
    if (st.score.has(el)) continue;
    const piece = { el, minion: el.closest('.mn') };
    st.score.set(el, piece);
    load(el.dataset.model).then(g => {
      if (!g || st.score.get(el) !== piece) return;
      const obj = T.cloneSkinned(g.scene), model = new T.Group();
      obj.position.set(-g.fit.x, -g.fit.y, -g.fit.z);
      model.add(obj);
      model.rotation.x = 0.48;
      model.rotation.y = -0.4;
      model.visible = false;
      st.scene.add(model);
      Object.assign(piece, { obj, model, fit: Math.max(g.fit.h + g.fit.d * 0.45, Math.hypot(g.fit.w, g.fit.d) * 0.85) });
      if (piece.minion) {
        piece.mixer = new T.AnimationMixer(obj);
        piece.clips = {
          idle: pick(g.animations, [], /idle/),
          walk: pick(g.animations, [], /walk|run/),
          hit: pick(g.animations, [], /attack|atk/),
        };
      }
      el.classList.add('rendered');
      kick();
    });
  }
}

function drawScore(piece, dt) {
  if (!piece.model) return;
  const { el, model, minion, mixer } = piece;
  const r = el.getBoundingClientRect();
  model.visible = !!r.width;
  if (!model.visible) return;
  model.position.set(r.left + r.width / 2, -(r.bottom - r.height * 0.13), 0);
  model.scale.setScalar(r.height * 0.78 / piece.fit);
  if (!minion) return;
  model.rotation.y = minion.dataset.dir === '-1' ? -0.9 : 0.9;
  const motion = minion.classList.contains('hit') ? 'hit' : minion.classList.contains('walk') ? 'walk' : 'idle';
  if (motion !== piece.motion) {
    const clip = piece.clips[motion] || piece.clips.idle;
    if (piece.act) piece.act.stop();
    piece.act = clip && mixer.clipAction(clip).reset().play();
    piece.motion = motion;
  }
  mixer.update(dt);
}

function cardRect(inst) {
  const el = document.querySelector(`#app .cd[data-u="${inst.uid}"]`);
  if (el) { const r = el.getBoundingClientRect(); if (r.width) { inst.last = r; return r; } }
  return inst.dying || inst.leaving ? inst.last : null;
}

function kick() { if (!st.raf && (st.insts.size || st.score.size)) { st.last = performance.now(); st.raf = requestAnimationFrame(frame); } }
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
    const scale = Math.min(r.height * (inst.spec.h || 1.05) / inst.h0, r.width * 1.3 / inst.w0);
    inst.spin.position.set(r.left + r.width / 2, -(r.top + r.height * 0.66), 0);
    inst.spin.scale.setScalar(scale * pop);
    if (inst.turn) { const k = Math.min(1, (now - inst.turn.t0) / 180); inst.spin.rotation.y += (inst.turn.to - inst.spin.rotation.y) * k; }
    if (inst.lunge) { const k = (now - inst.lunge.t0) / 520; if (k >= 1) { inst.lunge = null; inst.grp.position.set(0, 0, 0); } else { const s = Math.sin(Math.PI * k); inst.grp.position.set(inst.lunge.dx * s * inst.h0 * 0.35, s * inst.h0 * 0.08, s * inst.h0 * 0.3); } }
    if (inst.topple) { const k = Math.min(1, (now - inst.topple) / 700); inst.grp.rotation.z = -k * k * 1.45; inst.grp.position.y = -k * inst.h0 * 0.1; }
    inst.mixer.update(dt);
    if (inst.fading) inst.fading();
  }
  for (const piece of st.score.values()) drawScore(piece, dt);
  st.r.render(st.scene, st.cam);
  if (st.insts.size || st.score.size) st.raf = requestAnimationFrame(frame);
  else st.r.clear();
}
