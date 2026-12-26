/* Battlefield unit models and the score lane share a transparent WebGL overlay.
   The module loads when the board first needs a 3D piece. */
import * as T from './vendor/three-lite.js';
import { MeshoptDecoder } from './vendor/meshopt_decoder.mjs';

const st = { r: null, scene: null, cam: null, cv: null, insts: new Map(), score: new Map(), tpl: new Map(), animateChampions: true, raf: 0, last: 0, w: 0, h: 0 };
const PHONE = () => innerWidth < 700;
const MAX = () => (PHONE() ? 6 : 12);
const TEMPLATE_LIMIT = 24;
const ARENA_TILT = Math.PI * 0.26;
const DEPTH_SCALE = Math.sin(ARENA_TILT);

function ensure() {
  if (st.r) { if (!st.cv.isConnected) document.body.appendChild(st.cv); return true; }
  let r;
  try { r = new T.WebGLRenderer({ alpha: true, antialias: !PHONE(), powerPreference: 'low-power' }); } catch (e) { console.warn('3D off: no WebGL', e); st.err = 'no WebGL'; return false; }
  r.setClearColor(0x000000, 0);
  r.outputColorSpace = T.SRGBColorSpace;
  st.r = r; st.cv = r.domElement; st.cv.className = 'm3d'; st.cv.setAttribute('aria-hidden', 'true');
  document.body.appendChild(st.cv);
  st.feet = document.body.appendChild(document.createElement('div'));
  st.feet.className = 'm3d-feet'; st.feet.setAttribute('aria-hidden', 'true');
  st.scene = new T.Scene();
  st.scene.add(new T.HemisphereLight(0xffffff, 0x445566, 2.2));
  const key = new T.DirectionalLight(0xffffff, 2.4); key.position.set(-0.4, 0.8, 1); st.scene.add(key);
  const rim = new T.DirectionalLight(0x9fd8ff, 1.2); rim.position.set(0.6, 0.3, -1); st.scene.add(rim);
  st.cam = new T.OrthographicCamera(0, 1, 0, -1, -5000, 5000);
  size();
  addEventListener('resize', () => { size(); if (hasModels()) kick(); });
  addEventListener('scroll', () => { if (hasModels()) kick(); }, true);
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
      if (url.startsWith('models/units/')) liveIdle(g);
      const blade = url === 'models/riven.glb' ? g.scene.getObjectByName('ReforgedBlade') : null;
      const weapon = blade?.parent;
      // Size Riven from her base mesh, so extending the sword never shrinks the figure.
      weapon?.remove(blade);
      g.fit = fitModel(g, !url.startsWith('models/score/'));
      weapon?.add(blade);
      res(g);
    }, undefined, e => { console.warn('3D model failed to load', url, e); st.err = 'load ' + url + ' ' + (e && e.message || e); res(null); });
  });
  st.tpl.set(url, template);
  trimTemplates();
  return template;
}

/* Jungle monsters only: a model whose idle clip holds one still pose (Blue Sentinel ships that way)
   gets a slow breathing loop built from that pose, so it idles like the other monsters. */
const IDLE_SWAY = {
  Pelvis: [0, .02, .015], Spine1: [.02, 0, 0], Spine2: [.03, .02, 0], Spine3: [.03, -.02, 0], Head: [-.05, .04, 0],
  L_Clavicle: [0, 0, .03], R_Clavicle: [0, 0, -.03], L_Shoulder: [.04, 0, .05], R_Shoulder: [.04, 0, -.05],
  L_ElbowUpper: [.05, 0, 0], R_ElbowUpper: [.05, 0, 0], BackRock: [.04, .04, 0],
  L_ShoulderRock1: [.05, 0, .04], L_ShoulderRock2: [.06, .03, 0], L_ShoulderRock3: [0, .05, .05],
  R_ShoulderRock1: [.05, 0, -.04], R_ShoulderRock2: [.06, -.03, 0], R_ShoulderRock3: [0, -.05, -.05],
};
function trackMoves(t) {
  const n = t.getValueSize(), v = t.values;
  for (let i = n; i < v.length; i++) if (Math.abs(v[i] - v[i % n]) > 1e-4) return true;
  return false;
}
function quatMul(a, b) {
  return [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
}
function eulerQuat([x, y, z]) {
  const c = [Math.cos(x / 2), Math.cos(y / 2), Math.cos(z / 2)], s = [Math.sin(x / 2), Math.sin(y / 2), Math.sin(z / 2)];
  return [s[0] * c[1] * c[2] + c[0] * s[1] * s[2], c[0] * s[1] * c[2] - s[0] * c[1] * s[2], c[0] * c[1] * s[2] + s[0] * s[1] * c[2], c[0] * c[1] * c[2] - s[0] * s[1] * s[2]];
}
function liveIdle(g) {
  const clip = pick(g.animations, [], /idle/);
  if (!clip || !clip.tracks.length || clip.tracks.some(trackMoves)) return;
  const D = 2.6, N = 13, times = Array.from({ length: N }, (_, i) => D * i / (N - 1));
  let swayed = 0;
  const tracks = clip.tracks.map(t => {
    const dot = t.name.lastIndexOf('.'), bone = t.name.slice(0, dot), prop = t.name.slice(dot + 1);
    const n = t.getValueSize(), base = Array.from(t.values.slice(0, n));
    const amp = IDLE_SWAY[bone];
    if (prop === 'quaternion' && amp) {
      swayed++;
      const lag = (bone.length % 5) * .25; // limbs trail the chest a little so the loop doesn't read as one stiff piece
      const vals = times.flatMap((_, i) => { const w = Math.sin(2 * Math.PI * i / (N - 1) - lag); return quatMul(base, eulerQuat(amp.map(a => a * w * 3))); });
      return new t.constructor(t.name, times, vals);
    }
    return new t.constructor(t.name, [0, D], base.concat(base));
  });
  if (!swayed) return;
  g.animations[g.animations.indexOf(clip)] = new clip.constructor(clip.name, D, tracks);
}

function fitModel(g, champion) {
  // The bind pose can include weapons and props stowed away by the idle clip.
  const idle = champion && pick(g.animations, [], /idle/);
  const mixer = idle && new T.AnimationMixer(g.scene);
  if (mixer) {
    mixer.clipAction(idle).play();
    mixer.setTime(idle.duration * .15);
  }
  g.scene.updateMatrixWorld(true);
  const box = new T.Box3().setFromObject(g.scene, true);
  const sz = box.getSize(new T.Vector3()), center = box.getCenter(new T.Vector3());
  const feet = [];
  if (mixer) {
    g.scene.traverse(o => {
      if (o.isBone && /^(?:[lr][_.-]?)?foot(?:[_.-]?[lr])?$/i.test(o.name)) feet.push(o.getWorldPosition(new T.Vector3()));
    });
    mixer.stopAllAction();
    g.scene.updateMatrixWorld(true);
  }
  const y = feet.length ? Math.max(box.min.y, Math.min(...feet.map(f => f.y)) - sz.y * .06) : box.min.y;
  const x = feet.length ? feet.reduce((sum, f) => sum + f.x, 0) / feet.length : center.x;
  const z = feet.length ? feet.reduce((sum, f) => sum + f.z, 0) / feet.length : center.z;
  return { h: box.max.y - y || 1, w: sz.x, d: sz.z, x, z, y };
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
  const materialFor = m => inst.spec.shadow
    ? new T.MeshBasicMaterial({ color: 0x000000, opacity: .86, transparent: true, side: m.side })
    : m.clone();
  obj.traverse(o => {
    o.frustumCulled = false;
    if (o.material) o.material = Array.isArray(o.material) ? o.material.map(materialFor) : materialFor(o.material);
  });
  obj.position.set(-g.fit.x, -g.fit.y, -g.fit.z);
  const root = new T.Group(), view = new T.Group(), facing = new T.Group();
  root.visible = false;
  root.add(view);
  view.rotation.x = ARENA_TILT;
  view.add(facing);
  facing.add(obj);
  const marker = st.feet.appendChild(document.createElement('i'));
  marker.hidden = true;
  marker.classList.toggle('friendly', inst.friendly);
  st.scene.add(root);
  const mixer = new T.AnimationMixer(obj), a = inst.spec;
  const blade = inst.url === 'models/riven.glb' ? obj.getObjectByName('ReforgedBlade') : null;
  if (blade) blade.visible = !!inst.reforged;
  const clips = {
    idle: pick(g.animations, a.idle, /idle/),
    aggro: a.spawn && g.animations.find(c => c.name === 'Aggro'),
    contested: a.spawn && g.animations.find(c => c.name === 'Contested'),
    spawn: a.spawn && g.animations.find(c => c.name === 'Spawn'),
    atk: pick(g.animations, a.atk, /spell|attack/),
    die: pick(g.animations, a.die, /death|die/),
    ultIdle: blade && g.animations.find(c => c.name === 'UltimateIdle'),
    ultAtk: blade && g.animations.find(c => c.name === 'UltimateAttack'),
  };
  Object.assign(inst, { obj, root, facing, marker, mixer, clips, blade, fit: g.fit, born: performance.now() });
  idlePose(inst);
  if (inst.queued) { const q = inst.queued; inst.queued = null; q(); }
}

function idleClip(inst) {
  const { clips, arena, enemies } = inst;
  return (inst.reforged && clips.ultIdle) || (arena != null && ((enemies.length && clips.contested) || clips.aggro)) || clips.idle;
}

function idlePose(inst, previous) {
  const clip = idleClip(inst);
  if (!clip) return;
  if (!previous) inst.mixer.stopAllAction();
  const idle = inst.idle = inst.mixer.clipAction(clip).reset().play();
  if (previous && previous !== idle) idle.crossFadeFrom(previous, .18, false);
  if (!previous) {
    idle.time = clip.duration * .15;
    inst.mixer.update(0);
  }
}

function fade(inst, ms, done) {
  const t0 = performance.now(), mats = [];
  inst.root.traverse(o => { if (o.material) for (const m of [].concat(o.material)) { m.transparent = true; mats.push([m, m.opacity]); } });
  inst.fading = () => { const k = Math.min(1, (performance.now() - t0) / ms); for (const [m, o0] of mats) m.opacity = o0 * (1 - k); inst.marker.style.opacity = 1 - k; if (k >= 1) { inst.fading = null; done(); } };
}
function drop(inst) {
  if (st.insts.get(inst.uid) !== inst) return;
  st.insts.delete(inst.uid);
  if (inst.root) { st.scene.remove(inst.root); inst.marker.remove(); }
  if (inst.mixer) { inst.mixer.stopAllAction(); inst.mixer.uncacheRoot(inst.obj); }
  if (inst.root) inst.root.traverse(o => {
    if (o.material) for (const m of [].concat(o.material)) m.dispose();
    if (o.isSkinnedMesh) o.skeleton.dispose();
  });
  trimTemplates();
  if (inst.replay) showArenas();
}

function showArenas() {
  const contested = new Set([...st.insts.values()].filter(i => i.enemies.length && !i.leaving && !i.dying).map(i => String(i.arena)));
  for (const el of document.querySelectorAll('#app .bf')) el.classList.toggle('m3d-arena', contested.has(el.dataset.bfi));
}

function addInstance(data) {
  const inst = { ...data, uid: String(data.uid), spawnPending: st.animateChampions && data.spawnPending };
  st.insts.set(inst.uid, inst);
  inst.ready = load(inst.url).then(g => {
    if (st.insts.get(inst.uid) !== inst) return false;
    if (!g) { drop(inst); return false; }
    build(inst, g); kick();
    return true;
  });
  return inst;
}

/* Synchronize the visible champions and the opponents in each battlefield. */
export function sync(list, animate = true) {
  if (!list.length && !st.r) return;
  if (!ensure()) return false; // no WebGL here: app.js turns 3D off for this visit
  const stopMotion = st.animateChampions && !animate;
  st.animateChampions = animate;
  const want = new Set(list.map(x => String(x.uid)));
  for (const inst of [...st.insts.values()]) {
    if (!animate && (inst.replay || !want.has(inst.uid) || inst.dying || inst.leaving)) {
      drop(inst);
      continue;
    }
    if (inst.replay) {
      if (!inst.active()) drop(inst);
    } else if (!want.has(inst.uid) && !inst.dying && !inst.leaving) {
      inst.leaving = true; // moved off the battlefield without dying: shrink away
      if (inst.obj) fade(inst, 260, () => drop(inst)); else drop(inst);
    } else if (stopMotion) {
      inst.motion = null; inst.recoil = null; inst.queued = null;
      inst.spawn = null; inst.spawnPending = false;
      if (inst.mixer) idlePose(inst);
    }
  }
  for (const x of list) {
    const uid = String(x.uid); let inst = st.insts.get(uid);
    if (inst && (inst.url !== x.url || inst.spec.shadow !== x.spec.shadow || inst.leaving || inst.dying)) { drop(inst); inst = null; }
    if (inst) {
      if (inst.marker && x.friendly !== inst.friendly) inst.marker.classList.toggle('friendly', x.friendly);
      if (inst.blade) inst.blade.visible = !!x.reforged;
      Object.assign(inst, { enemies: x.enemies, friendly: x.friendly, arena: x.arena, visibleAfter: x.visibleAfter, reforged: x.reforged });
      continue;
    }
    if (st.insts.size >= MAX()) continue;
    addInstance(x);
  }
  showArenas();
  kick();
}

function replayRect(piece, arena) {
  const height = Math.min(126, arena.height * .42, arena.width / piece.count);
  const width = height * .72, gap = Math.min(width + 8, arena.width / (piece.count + 1));
  const left = arena.left + arena.width / 2 + (piece.index - (piece.count - 1) / 2) * gap - width / 2;
  const top = arena.top + arena.height * (piece.row ? .77 : .31) - height * .7;
  return { left, top, width, height, right: left + width, bottom: top + height };
}

/* Auto-passing can finish a clash before the next board render. Stage the missing fighters briefly. */
export function replayFight(id, list, active, effect) {
  if (!ensure()) return false;
  const cast = new Map(), entries = new Map(list.map(u => [String(u.uid), u]));
  for (const u of list) {
    if (!u.url) continue;
    let inst = st.insts.get(String(u.uid));
    if (!u.live) {
      if (inst) drop(inst);
      inst = st.insts.get(`clash-${id}-${u.uid}`);
      if (!inst && st.insts.size < MAX()) inst = addInstance({ ...u, uid: `clash-${id}-${u.uid}`, replay: true, active });
    }
    if (inst) cast.set(String(u.uid), inst);
  }
  showArenas();
  Promise.all([...cast.values()].map(inst => inst.ready)).then(() => {
    if (!active()) return;
    const arena = battlefieldRect(list[0].arena);
    if (!arena) return;
    const rectFor = uid => {
      const u = entries.get(String(uid));
      return u ? (u.live && unitCardRect(uid)) || replayRect(u, arena) : null;
    };
    let index = 0;
    for (const [uid, inst] of cast) {
      if (st.insts.get(inst.uid) !== inst || !inst.obj) continue;
      const wait = 120 + 270 * index++;
      if (inst.replay) inst.retireAt = performance.now() + wait + 1080;
      setTimeout(() => {
        if (!active() || st.insts.get(inst.uid) !== inst) return;
        const u = entries.get(uid), target = nearestEnemy(u, foot(rectFor(uid), arena), rectFor, arena);
        if (!target) return;
        const aim = { ...target, uid: cast.get(String(target.uid))?.uid || target.uid };
        attack(inst.uid, aim, origin => effect(inst.spec.fx, origin, target.rect));
      }, wait);
    }
  });
}

/* Face the opposing piece, advance into the strike, and recover to the card. */
export function attack(uid, target, hit) {
  if (!st.animateChampions) return false;
  const inst = st.insts.get(String(uid)); if (!inst || inst.dying || inst.leaving) return false;
  const go = () => {
    if (inst.motion?.act) inst.motion.act.stop();
    const previous = inst.spawn || inst.idle;
    inst.spawn = null; inst.spawnPending = false;
    const clip = (inst.reforged && inst.clips.ultAtk) || inst.clips.atk;
    const duration = clip ? Math.min(1100, Math.max(620, clip.duration * 1000)) : 640;
    const motion = inst.motion = { elapsed: 0, duration, strikeAt: duration * .44, target, hit };
    if (clip) {
      const act = motion.act = inst.mixer.clipAction(clip);
      act.reset().setLoop(T.LoopOnce, 1);
      act.clampWhenFinished = true;
      act.setEffectiveTimeScale(clip.duration * 1000 / (duration * .88));
      if (previous) act.crossFadeFrom(previous, 0.12, false);
      act.play();
    }
    kick();
  };
  if (inst.obj) go(); else inst.queued = go;
  return true;
}

/* the champion's card died: play its death where the card last stood, then fade it out */
export function die(uid, rect) {
  const inst = st.insts.get(String(uid)); if (!inst || inst.dying) return false;
  inst.dying = true; inst.deathPos = inst.pos; if (rect) inst.last = rect;
  if (inst.blade) inst.blade.visible = false;
  const previous = inst.motion?.act || inst.spawn || inst.idle;
  inst.motion = null; inst.spawn = null; inst.spawnPending = false;
  const go = () => {
    let ms = 900;
    if (inst.clips.die) {
      const act = inst.mixer.clipAction(inst.clips.die); act.reset(); act.setLoop(T.LoopOnce, 1); act.clampWhenFinished = true;
      if (previous) act.crossFadeFrom(previous, 0.12, false);
      act.play(); ms = Math.min(2600, inst.clips.die.duration * 1000);
    } else inst.topple = performance.now(); // no death clip: it falls over
    setTimeout(() => { if (st.insts.get(inst.uid) === inst) fade(inst, 450, () => drop(inst)); }, ms);
    kick();
  };
  if (inst.obj) go(); else drop(inst);
  return true;
}

export function stat(withPositions = false) {
  const built = [...st.insts.values()].filter(i => i.obj).length;
  const score = [...st.score.values()].filter(i => i.model).length;
  const status = { gl: !!st.r, n: st.insts.size, built, score, raf: !!st.raf, w: st.w, h: st.h, err: st.err || '' };
  if (withPositions) status.fighters = [...st.insts.values()].map(i => ({ uid: i.uid, url: i.url, pos: i.pos, yaw: i.facing?.rotation.y, striking: !!i.motion }));
  return status;
}
export function opponent(uid) {
  const inst = st.insts.get(String(uid));
  const r = inst && !inst.dying && !inst.leaving && unitCardRect(uid);
  if (!r) return null;
  const arena = battlefieldRect(inst.arena);
  return nearestEnemy(inst, foot(r, arena), unitCardRect, arena);
}
export function clearChampions() {
  const changed = st.insts.size > 0;
  for (const inst of st.insts.values()) drop(inst);
  for (const el of document.querySelectorAll('#app .m3d-arena')) el.classList.remove('m3d-arena');
  if (changed) kick();
}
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

function unitCard(uid) {
  return document.querySelector(`#app :is(.bf, .base) .cd[data-u="${uid}"]`);
}

function unitCardRect(uid) {
  const r = unitCard(uid)?.getBoundingClientRect();
  return r?.width ? r : null;
}

const battlefieldRect = i => document.querySelector(`#app .bf[data-bfi="${i}"]`)?.getBoundingClientRect();
function foot(r, arena) {
  const y = r.top + r.height * .70;
  const towardCenter = arena ? arena.top + arena.height / 2 - y : 0;
  return { x: r.left + r.width / 2, y: y + Math.max(-r.height * .12, Math.min(r.height * .12, towardCenter)) };
}
function nearestEnemy(inst, from, rectFor, arena) {
  let best = null, bestDistance = Infinity;
  for (const uid of inst.enemies) {
    const rect = rectFor(uid);
    if (!rect) continue;
    const pos = foot(rect, arena);
    const dist = Math.hypot(pos.x - from.x, (pos.y - from.y) / DEPTH_SCALE);
    if (dist < bestDistance) { best = { uid, rect, ...pos }; bestDistance = dist; }
  }
  return best;
}

function drawChampion(inst, r, rectFor, arenaFor, now, dt) {
  const arena = arenaFor(inst.arena);
  const from = inst.deathPos || foot(r, arena), motion = inst.motion;
  const elapsed = motion ? (motion.elapsed += dt * 1000) : 0;
  let x = from.x, y = from.y, target;
  if (!inst.dying && !inst.leaving) {
    if (motion?.target) {
      const fresh = motion.target.uid !== undefined && rectFor(motion.target.uid);
      target = fresh ? foot(fresh, arena) : motion.target;
    } else {
      target = nearestEnemy(inst, from, rectFor, arena);
      if (!target && arena) target = { x: arena.left + arena.width / 2, y: arena.top + arena.height / 2 };
      if (!target && inst.arena == null) target = { x: from.x, y: st.h / 2 };
    }
  }

  const scale = Math.min(r.height * (inst.spec.h || 1.10) / inst.fit.h, r.width * (inst.spec.w || 1.38) / Math.max(inst.fit.w, inst.fit.d));
  const modelScale = inst.spec.scale ?? 1;
  if (target) {
    const dx = target.x - from.x, dy = target.y - from.y;
    const distance = Math.hypot(dx, dy);
    if (distance > 1) {
      const yaw = Math.atan2(dx, dy / DEPTH_SCALE);
      const delta = yaw - inst.facing.rotation.y;
      inst.facing.rotation.y += Math.atan2(Math.sin(delta), Math.cos(delta)) * (st.animateChampions && inst.pos ? Math.min(1, dt * 15) : 1);
    }
    if (motion && distance > 1) {
      const phase = elapsed < motion.strikeAt ? elapsed / motion.strikeAt : (motion.duration - elapsed) / (motion.duration - motion.strikeAt);
      const k = Math.max(0, Math.min(1, phase));
      const reach = Math.min(distance * 0.45, r.height * (inst.spec.ranged ? 0.09 : 0.39)) / distance;
      x += dx * reach * k * k * (3 - 2 * k);
      y += dy * reach * k * k * (3 - 2 * k);
    }
  }
  if (motion) {
    if (!motion.landed && elapsed >= motion.strikeAt) {
      motion.landed = true;
      const defender = target && st.insts.get(String(motion.target?.uid));
      if (defender && !defender.dying && !inst.spec.ranged) defender.recoil = { start: now, dx: target.x - x, dy: target.y - y };
      const hit = motion.hit; motion.hit = null;
      if (hit) hit({ x, y: y - inst.fit.h * scale * modelScale * .35 });
    }
    if (elapsed >= motion.duration) {
      if (motion.act) idlePose(inst, motion.act);
      inst.motion = null;
    }
  }
  if (!inst.motion && !inst.dying && !inst.leaving) {
    if (inst.spawnPending) {
      inst.spawnPending = false;
      if (st.animateChampions && inst.clips.spawn) {
        inst.mixer.stopAllAction();
        const act = inst.spawn = inst.mixer.clipAction(inst.clips.spawn).reset().setLoop(T.LoopOnce, 1);
        act.setEffectiveTimeScale(0).play();
        inst.spawnAt = now;
        inst.born = now - 320; // The landing already provides the entrance motion.
      }
    }
    if (inst.spawn) {
      // Keep the landing on time even if impact effects cost a frame.
      const clip = inst.clips.spawn, { start, speed } = inst.spec.spawn;
      inst.spawn.time = Math.min(clip.duration, start + (now - inst.spawnAt) * speed / 1000);
      if (inst.spawn.time === clip.duration) {
        idlePose(inst, inst.spawn);
        inst.spawn = null;
      }
    } else {
      const clip = idleClip(inst);
      if (clip && clip !== inst.idle?.getClip()) idlePose(inst, st.animateChampions ? inst.idle : null);
    }
  }
  if (inst.recoil && !inst.dying) {
    const k = (now - inst.recoil.start) / 220;
    if (k >= 1) inst.recoil = null;
    else {
      const { dx, dy } = inst.recoil;
      const nudge = Math.sin(Math.PI * k) * r.width * .10 / Math.max(1, Math.hypot(dx, dy));
      x += dx * nudge;
      y += dy * nudge;
    }
  }
  inst.pos = { x, y };
  const appear = st.animateChampions ? Math.min(1, (now - inst.born) / 320) : 1;
  const visibleScale = scale * (.18 + .82 * (1 - (1 - appear) ** 3));
  inst.root.position.set(x, -y, y * .25);
  inst.root.scale.setScalar(visibleScale * modelScale);
  const markerScale = Math.min(inst.fit.h * .21, Math.max(inst.fit.w, inst.fit.d) * .34) * visibleScale / 32;
  inst.marker.style.transform = `translate3d(${x}px,${y}px,0) translate(-50%,-50%) scale(${markerScale})`;
  if (inst.topple) {
    const k = Math.min(1, (now - inst.topple) / 700);
    inst.facing.rotation.z = -k * k * 1.45;
  }
  if (st.animateChampions) inst.mixer.update(dt);
  if (inst.fading) inst.fading();
}

function hasModels() {
  for (const inst of st.insts.values()) if (inst.obj) return true;
  for (const piece of st.score.values()) if (piece.model) return true;
  return false;
}
function kick() { if (!st.raf && st.r) { st.last = performance.now(); st.raf = requestAnimationFrame(frame); } }
function frame(now) {
  st.raf = 0;
  const moving = st.animateChampions || st.score.size > 0;
  if (moving && PHONE() && now - st.last < 30 && !document.hidden) { st.raf = requestAnimationFrame(frame); return; } // about 30 frames a second on phones, to save battery
  if (!document.querySelector('#app .bf')) { clear(); return; } // left the game screen
  const dt = Math.min(0.10, (now - st.last) / 1000); st.last = now;
  const cards = new Map(), arenas = new Map();
  const rectFor = uid => {
    if (!cards.has(String(uid))) cards.set(String(uid), unitCardRect(uid));
    return cards.get(String(uid));
  };
  const arenaFor = i => {
    if (!arenas.has(i)) arenas.set(i, battlefieldRect(i));
    return arenas.get(i);
  };
  for (const inst of [...st.insts.values()]) {
    if (!inst.obj) continue;
    const held = st.animateChampions && (inst.spec.spawn
      ? unitCard(inst.uid)?.classList.contains('landing')
      : inst.visibleAfter > Date.now());
    inst.root.visible = !held;
    inst.marker.hidden = held;
    const arena = inst.replay && arenaFor(inst.arena);
    const live = arena ? replayRect(inst, arena) : rectFor(inst.uid);
    if (live) inst.last = live;
    const r = live || ((inst.dying || inst.leaving) && inst.last);
    if (!r) { if (!inst.dying) drop(inst); continue; }
    if (held) continue;
    if (inst.replay && inst.retireAt <= now && !inst.motion && !inst.dying && !inst.leaving) {
      if (inst.fallen) die(inst.uid, r);
      else { inst.leaving = true; fade(inst, 260, () => drop(inst)); }
    }
    drawChampion(inst, r, rectFor, arenaFor, now, dt);
  }
  for (const piece of st.score.values()) drawScore(piece, dt);
  st.r.render(st.scene, st.cam);
  if (moving && hasModels()) st.raf = requestAnimationFrame(frame);
}
