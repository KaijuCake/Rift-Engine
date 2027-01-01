/* Original low-poly fighters for the 3D champions, built from simple shapes (no model files).
   Each archetype is a generic fantasy figure in its own colors: a spell-caster, a launcher gunner,
   a wind swordsman, an armored knight and an axe warlord. Feet at y = 0, about 2 units tall, facing +z.
   pose(f, now) moves the parts each frame: idle breathing, the attack swing, and the fall when it dies. */
import * as T from './vendor/three-lite.js';

const mat = (c, o = {}) => new T.MeshStandardMaterial({ color: c, flatShading: true, roughness: o.r ?? .7, metalness: o.m ?? .05, emissive: o.e || 0x000000, emissiveIntensity: o.ei ?? 1 });
const mesh = (g, m, x = 0, y = 0, z = 0) => { const o = new T.Mesh(g, m); o.position.set(x, y, z); return o; };
const pivot = (x, y, z, ...kids) => { const g = new T.Group(); g.position.set(x, y, z); kids.forEach(k => g.add(k)); return g; };
const cap = (r, l, s = 6) => new T.CapsuleGeometry(r, l, 2, s);

// a body shared by all five: legs, hips, chest, head, and two arms that swing from the shoulder
function body(p) {
  const root = new T.Group(), rig = new T.Group(); root.add(rig);
  const skin = mat(p.skin), cloth = mat(p.cloth), trim = mat(p.trim, { m: .5, r: .4 }), dark = mat(p.dark);
  const legL = pivot(-.15, .78, 0, mesh(cap(.1, .5), dark, 0, -.38, 0), mesh(new T.BoxGeometry(.2, .1, .3), trim, 0, -.74, .05));
  const legR = pivot(.15, .78, 0, mesh(cap(.1, .5), dark, 0, -.38, 0), mesh(new T.BoxGeometry(.2, .1, .3), trim, 0, -.74, .05));
  const hips = mesh(new T.CylinderGeometry(.26, .3, .22, 7), cloth, 0, .86, 0);
  const torso = pivot(0, .95, 0, mesh(new T.CylinderGeometry(p.chest || .3, .25, .58, 7), cloth, 0, .3, 0), mesh(new T.TorusGeometry(.26, .04, 4, 8), trim, 0, .02, 0));
  torso.children[1].rotation.x = Math.PI / 2;
  const head = pivot(0, .7, 0, mesh(new T.IcosahedronGeometry(.2, 1), skin, 0, .14, 0));
  torso.add(head);
  const arm = side => pivot(side * (p.chest || .3) * 1.12, .52, 0, mesh(cap(.075, .38), cloth, 0, -.24, 0), mesh(new T.IcosahedronGeometry(.08, 0), skin, 0, -.5, 0));
  const armL = arm(-1), armR = arm(1);
  torso.add(armL, armR);
  rig.add(legL, legR, hips, torso);
  return { root, rig, torso, head, armL, armR, legL, legR, m: { skin, cloth, trim, dark } };
}

const BUILD = {
  // spell-caster: long robe, tall collar, a glowing orb that orbits the free hand
  caster(p) {
    const f = body(p);
    f.rig.add(mesh(new T.ConeGeometry(.42, .95, 8, 1, true), f.m.cloth, 0, .48, 0));
    f.legL.visible = f.legR.visible = false;
    f.head.add(mesh(new T.ConeGeometry(.24, .34, 7), f.m.dark, 0, .3, -.04)); // pointed cowl
    f.head.children[1].rotation.x = -.35;
    f.torso.add(mesh(new T.CylinderGeometry(.2, .32, .14, 7), f.m.trim, 0, .62, 0));
    const orb = mesh(new T.IcosahedronGeometry(.13, 1), mat(p.glow, { e: p.glow, ei: 1.6, r: .2 }));
    const halo = mesh(new T.TorusGeometry(.2, .02, 4, 12), mat(p.glow, { e: p.glow, ei: 1.2 }));
    f.orb = pivot(.45, 1.15, .2, orb, halo); f.rig.add(f.orb);
    return f;
  },
  // gunner: light build, goggles, a big tube launcher on the right shoulder
  gunner(p) {
    const f = body(p);
    f.head.add(mesh(new T.TorusGeometry(.2, .035, 4, 10), f.m.dark, 0, .18, .02));
    f.head.add(mesh(new T.BoxGeometry(.28, .09, .06), mat(p.glow, { e: p.glow, ei: .8 }), 0, .18, .19));
    const tube = mesh(new T.CylinderGeometry(.13, .15, .9, 8), f.m.trim, 0, 0, 0); tube.rotation.x = Math.PI / 2;
    const mouth = mesh(new T.CylinderGeometry(.17, .13, .14, 8), f.m.dark, 0, 0, .5); mouth.rotation.x = Math.PI / 2;
    const fin = mesh(new T.BoxGeometry(.04, .2, .25), f.m.cloth, 0, .16, -.3);
    const flash = mesh(new T.ConeGeometry(.16, .4, 7), mat(0xffc34d, { e: 0xff8a1f, ei: 2 }), 0, 0, .78); flash.rotation.x = Math.PI / 2; flash.visible = false;
    f.gun = pivot(.36, .64, .05, tube, mouth, fin, flash); f.gun.rotation.y = .65; f.flash = flash; f.torso.add(f.gun);
    f.armR.rotation.x = -1.2; f.armR.rotation.z = .25;
    return f;
  },
  // wind swordsman: long scarf, a thin long blade held low in the right hand
  blade(p) {
    const f = body(p);
    f.head.add(mesh(new T.BoxGeometry(.42, .06, .06), f.m.trim, 0, .2, .17)); // headband
    const scarf = []; let prev = f.torso;
    for (let i = 0; i < 4; i++) { const s = pivot(0, i ? -.02 : .55, i ? -.2 : -.18, mesh(new T.BoxGeometry(.16, .04, .22), mat(p.glow), 0, 0, -.1)); prev.add(s); scarf.push(s); prev = s; }
    f.scarf = scarf;
    const steel = mat(0xdfe6ee, { m: .8, r: .25 });
    const sword = pivot(0, -.5, 0, mesh(new T.BoxGeometry(.035, 1.05, .08), steel, 0, .6, 0), mesh(new T.BoxGeometry(.2, .04, .1), f.m.trim, 0, .06, 0), mesh(new T.CylinderGeometry(.03, .03, .18, 5), f.m.dark, 0, -.05, 0));
    sword.rotation.x = 1.1; f.sword = sword; f.armR.add(sword);
    return f;
  },
  // knight: broad armor, round pauldrons, a wide sword held upright
  knight(p) {
    const f = body({ ...p, chest: .36 });
    const plate = mat(p.trim, { m: .6, r: .35 });
    f.head.add(mesh(new T.CylinderGeometry(.22, .23, .3, 8), plate, 0, .15, 0), mesh(new T.BoxGeometry(.26, .04, .03), f.m.dark, 0, .16, .22), mesh(new T.ConeGeometry(.06, .22, 5), mat(p.glow), 0, .38, 0));
    for (const s of [-1, 1]) f.torso.add(mesh(new T.SphereGeometry(.17, 7, 4, 0, Math.PI * 2, 0, Math.PI / 2), plate, s * .4, .55, 0));
    const steel = mat(0xe8edf2, { m: .8, r: .25 });
    const sword = pivot(0, -.5, .05, mesh(new T.BoxGeometry(.13, 1.2, .04), steel, 0, .72, 0), mesh(new T.BoxGeometry(.38, .07, .1), plate, 0, .1, 0), mesh(new T.CylinderGeometry(.04, .04, .24, 6), f.m.dark, 0, -.04, 0));
    sword.rotation.x = .25; f.sword = sword; f.armR.add(sword);
    f.armR.rotation.x = -.35;
    return f;
  },
  // axe warlord: heavy and wide, a spiked collar and a great two-headed axe
  warlord(p) {
    const f = body({ ...p, chest: .38 });
    const iron = mat(p.trim, { m: .55, r: .4 });
    f.head.add(mesh(new T.DodecahedronGeometry(.23, 0), iron, 0, .16, 0), mesh(new T.BoxGeometry(.3, .05, .04), mat(p.glow, { e: p.glow, ei: .9 }), 0, .14, .21));
    for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2, s = mesh(new T.ConeGeometry(.05, .18, 4), iron, Math.cos(a) * .3, .62, Math.sin(a) * .3); s.rotation.z = -Math.cos(a) * .9; s.rotation.x = Math.sin(a) * .9; f.torso.add(s); }
    const haft = mesh(new T.CylinderGeometry(.035, .035, 1.5, 6), f.m.dark, 0, .55, 0);
    const steel = mat(0xcfd3d8, { m: .85, r: .3 });
    const b1 = mesh(new T.CylinderGeometry(.34, .34, .05, 10, 1, false, Math.PI * .2, Math.PI * .6), steel, .02, 1.15, 0); b1.rotation.x = Math.PI / 2;
    const b2 = mesh(new T.CylinderGeometry(.34, .34, .05, 10, 1, false, Math.PI * 1.2, Math.PI * .6), steel, -.02, 1.15, 0); b2.rotation.x = Math.PI / 2;
    const axe = pivot(0, -.5, .05, haft, b1, b2); axe.rotation.x = .2; f.axe = axe; f.armR.add(axe);
    f.armR.rotation.x = -.3;
    return f;
  },
};

export const PALETTE = {
  caster: { skin: 0xe9c3a6, cloth: 0x6a3fa0, trim: 0xf0c66a, dark: 0x2b1a46, glow: 0xff7ad9 },
  gunner: { skin: 0xf1cdb0, cloth: 0x2f8f6e, trim: 0x8a5a2b, dark: 0x22262c, glow: 0x7cf5ff },
  blade: { skin: 0xdcb08c, cloth: 0x8a5e3c, trim: 0x2d4a5c, dark: 0x1e2226, glow: 0x53c7d6 },
  knight: { skin: 0xe2bb98, cloth: 0x2a5c46, trim: 0xb9c3cc, dark: 0x1f2a24, glow: 0xf2c94c },
  warlord: { skin: 0xc79a7a, cloth: 0x7a1f24, trim: 0x4a4f57, dark: 0x1a1618, glow: 0xff4a3a },
};

export function make(kind, pal) {
  const f = (BUILD[kind] || BUILD.knight)({ ...PALETTE[kind] || PALETTE.knight, ...pal || {} });
  f.kind = kind; f.h = 2.05;
  f.root.traverse(o => { o.frustumCulled = false; });
  f.base = { armR: f.armR.rotation.clone(), armL: f.armL.rotation.clone() };
  return f;
}

export const ATK_MS = { caster: 900, gunner: 820, blade: 760, knight: 880, warlord: 960 };
const ease = k => 1 - Math.pow(1 - k, 3), bell = k => Math.sin(Math.PI * Math.min(1, Math.max(0, k)));

/* atk: { t0 } while attacking; die: t0 once dying. Returns the rig offset (x, y, z) in figure units */
export function pose(f, now, atk, die) {
  const t = now / 1000, br = Math.sin(t * 2.2);
  f.torso.scale.set(1 + br * .012, 1 + br * .02, 1);
  f.armL.rotation.set(f.base.armL.x + br * .05, 0, -.12 + br * .03);
  f.armR.rotation.copy(f.base.armR); f.armR.rotation.z += -br * .03 + .12;
  f.torso.rotation.set(0, 0, 0); f.rig.position.set(0, 0, 0); f.rig.rotation.set(0, 0, 0);
  f.legL.rotation.x = f.legR.rotation.x = 0;
  if (f.orb) { f.orb.position.set(.45 + Math.cos(t * 1.6) * .08, 1.15 + Math.sin(t * 2.4) * .06, .2 + Math.sin(t * 1.6) * .08); f.orb.rotation.y = t * 2; f.orb.scale.setScalar(1); }
  if (f.scarf) f.scarf.forEach((s, i) => { s.rotation.x = .25 + Math.sin(t * 3 - i * .8) * .18; s.rotation.y = Math.sin(t * 2.1 - i) * .12; });
  if (f.flash) f.flash.visible = false;
  if (atk) {
    const k = Math.min(1, (now - atk.t0) / ATK_MS[f.kind]);
    switch (f.kind) {
      case 'caster': { // raise the hand, the orb flies out and swells, then comes back
        const up = bell(k * 1.3); f.armL.rotation.x = -1.6 * up; f.armL.rotation.z = -.3 * up;
        const out = bell(k); f.orb.position.set(.2, 1.3 + out * .2, .2 + out * 1.4); f.orb.scale.setScalar(1 + out * .9);
        f.torso.rotation.x = .12 * up; break;
      }
      case 'gunner': { // brace, fire (flash and kick back), recover
        const kick = k > .35 ? bell((k - .35) / .4) : 0; f.flash.visible = k > .35 && k < .5;
        f.rig.position.z = -kick * .25; f.torso.rotation.x = -kick * .25; f.gun.rotation.x = -kick * .5; f.gun.scale.setScalar(1 + (k > .3 && k < .4 ? .08 : 0)); f.legL.rotation.x = -kick * .3; break;
      }
      case 'blade': { // dash in with a spinning slash, then step back
        const d = bell(k); f.rig.position.z = d * .7; f.rig.rotation.y = ease(Math.min(1, k * 1.4)) * Math.PI * 2;
        f.armR.rotation.x = -1.4 * d; f.armR.rotation.z = 1.1 * d; f.torso.rotation.x = .2 * d; break;
      }
      case 'knight': { // lift the sword high, bring it down hard
        const up = k < .45 ? ease(k / .45) : 1 - ease((k - .45) / .25);
        f.armR.rotation.x = f.base.armR.x - 2.6 * Math.max(0, up) + (k > .45 && k < .8 ? .4 : 0);
        f.torso.rotation.x = k > .45 ? .25 * bell((k - .45) / .4) : -.1 * up; f.rig.position.z = k > .45 ? .25 * bell((k - .45) / .5) : 0; break;
      }
      case 'warlord': { // wind up behind, leap and chop
        const up = k < .4 ? ease(k / .4) : Math.max(0, 1 - (k - .4) / .2);
        f.armR.rotation.x = f.base.armR.x - 2.9 * up; f.armL.rotation.x = -2.2 * up;
        const hop = k > .35 && k < .7 ? bell((k - .35) / .35) : 0; f.rig.position.y = hop * .35; f.rig.position.z = hop * .45;
        f.torso.rotation.x = k > .5 ? .35 * bell((k - .5) / .45) : -.15 * up; break;
      }
    }
  }
  if (die) { // knees give, it falls back and sinks; the weapon slips away
    const k = Math.min(1, (now - die) / 900), e = k * k;
    f.legL.rotation.x = f.legR.rotation.x = -.6 * Math.min(1, k * 2);
    f.rig.rotation.z = -e * 1.45; f.rig.position.y = -Math.min(1, k * 2) * .12; f.rig.position.x = e * .15;
    f.armR.rotation.x = -1.2 * e; f.armL.rotation.x = -1.4 * e; f.armL.rotation.z = -.6 * e;
    const w = f.sword || f.axe || f.gun; if (w) w.rotation.z = e * .9;
    if (f.orb) { f.orb.position.y = 1.15 - e * 1.1; f.orb.scale.setScalar(1 - e * .8); }
  }
}
