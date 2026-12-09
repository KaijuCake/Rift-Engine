// Builds models/test.glb: a plain stand-in figure (a body and a head) with Idle1, Spell1, Death and Attack1 clips,
// so the 3D champion code can be checked without any real champion model. Run: node tools/make-test-glb.js
const fs = require('fs'), path = require('path');
const bin = [], views = [], accs = [];
function add(arr, type, comps, opts) { // arr: Float32Array or Uint16Array
  const buf = Buffer.from(arr.buffer, arr.byteOffset, arr.byteLength); const off = bin.reduce((s, b) => s + b.length, 0);
  bin.push(buf); const pad = (4 - buf.length % 4) % 4; if (pad) bin.push(Buffer.alloc(pad));
  views.push(Object.assign({ buffer: 0, byteOffset: off, byteLength: buf.length }, opts && opts.target ? { target: opts.target } : {}));
  const a = { bufferView: views.length - 1, componentType: arr instanceof Uint16Array ? 5123 : 5126, count: arr.length / comps, type };
  if (opts && opts.minmax) { const mn = [], mx = []; for (let c = 0; c < comps; c++) { let lo = Infinity, hi = -Infinity; for (let i = c; i < arr.length; i += comps) { lo = Math.min(lo, arr[i]); hi = Math.max(hi, arr[i]); } mn.push(lo); mx.push(hi); } a.min = mn; a.max = mx; }
  accs.push(a); return accs.length - 1;
}
function box(w, h, d) { // 24 vertices with normals
  const x = w / 2, y = h / 2, z = d / 2, P = [], N = [], I = [];
  const faces = [[[1, 0, 0], [[x, -y, -z], [x, y, -z], [x, y, z], [x, -y, z]]], [[-1, 0, 0], [[-x, -y, z], [-x, y, z], [-x, y, -z], [-x, -y, -z]]], [[0, 1, 0], [[-x, y, -z], [-x, y, z], [x, y, z], [x, y, -z]]], [[0, -1, 0], [[-x, -y, z], [-x, -y, -z], [x, -y, -z], [x, -y, z]]], [[0, 0, 1], [[-x, -y, z], [x, -y, z], [x, y, z], [-x, y, z]]], [[0, 0, -1], [[x, -y, -z], [-x, -y, -z], [-x, y, -z], [x, y, -z]]]];
  faces.forEach(([n, vs], f) => { vs.forEach(v => { P.push(...v); N.push(...n); }); const b = f * 4; I.push(b, b + 1, b + 2, b, b + 2, b + 3); });
  return { p: add(new Float32Array(P), 'VEC3', 3, { minmax: true, target: 34962 }), n: add(new Float32Array(N), 'VEC3', 3, { target: 34962 }), i: add(new Uint16Array(I), 'SCALAR', 1, { target: 34963 }) };
}
const body = box(0.8, 1.2, 0.5), head = box(0.55, 0.55, 0.55);
const q = (ax, an) => { const s = Math.sin(an / 2); return [ax[0] * s, ax[1] * s, ax[2] * s, Math.cos(an / 2)]; };
const clips = [];
function clip(name, chans) { // chans: [node, path, times[], values[][]]
  const samplers = [], channels = [];
  for (const [node, p, t, v] of chans) { const ti = add(new Float32Array(t), 'SCALAR', 1, { minmax: true }), vi = add(new Float32Array(v.flat()), p === 'rotation' ? 'VEC4' : 'VEC3', p === 'rotation' ? 4 : 3); samplers.push({ input: ti, output: vi, interpolation: 'LINEAR' }); channels.push({ sampler: samplers.length - 1, target: { node, path: p } }); }
  clips.push({ name, samplers, channels });
}
// node 0 Root, node 1 Body (child of root), node 2 Head (child of body)
clip('Idle1', [[1, 'translation', [0, .8, 1.6], [[0, .6, 0], [0, .66, 0], [0, .6, 0]]], [2, 'rotation', [0, .8, 1.6], [q([0, 1, 0], -.25), q([0, 1, 0], .25), q([0, 1, 0], -.25)]]]);
clip('Spell1', [[1, 'rotation', [0, .25, .5, .9], [q([1, 0, 0], 0), q([1, 0, 0], -.5), q([1, 0, 0], .7), q([1, 0, 0], 0)]], [1, 'translation', [0, .5, .9], [[0, .6, 0], [0, .6, .4], [0, .6, 0]]]]);
clip('Attack1', [[1, 'rotation', [0, .3, .6], [q([0, 1, 0], 0), q([0, 1, 0], 1.2), q([0, 1, 0], 0)]]]);
clip('Death', [[1, 'rotation', [0, .4, 1.1], [q([0, 0, 1], 0), q([0, 0, 1], .3), q([0, 0, 1], 1.5)]], [1, 'translation', [0, 1.1], [[0, .6, 0], [.4, .25, 0]]]]);
const gltf = {
  asset: { version: '2.0', generator: 'rift-engine test figure' }, scene: 0, scenes: [{ nodes: [0] }],
  nodes: [{ name: 'Root', children: [1] }, { name: 'Body', mesh: 0, translation: [0, .6, 0], children: [2] }, { name: 'Head', mesh: 1, translation: [0, .9, 0] }],
  meshes: [{ primitives: [{ attributes: { POSITION: body.p, NORMAL: body.n }, indices: body.i, material: 0 }] }, { primitives: [{ attributes: { POSITION: head.p, NORMAL: head.n }, indices: head.i, material: 1 }] }],
  materials: [{ pbrMetallicRoughness: { baseColorFactor: [0.85, 0.35, 0.6, 1], metallicFactor: 0, roughnessFactor: .6 } }, { pbrMetallicRoughness: { baseColorFactor: [0.95, 0.85, 0.75, 1], metallicFactor: 0, roughnessFactor: .7 } }],
  animations: clips, accessors: accs, bufferViews: views,
};
const B = Buffer.concat(bin); gltf.buffers = [{ byteLength: B.length }];
let J = Buffer.from(JSON.stringify(gltf)); const jp = (4 - J.length % 4) % 4; J = Buffer.concat([J, Buffer.alloc(jp, 0x20)]);
const head12 = Buffer.alloc(12); head12.writeUInt32LE(0x46546C67, 0); head12.writeUInt32LE(2, 4); head12.writeUInt32LE(12 + 8 + J.length + 8 + B.length, 8);
const ch = (len, type) => { const b = Buffer.alloc(8); b.writeUInt32LE(len, 0); b.writeUInt32LE(type, 4); return b; };
fs.writeFileSync(path.join(__dirname, '..', 'models', 'test.glb'), Buffer.concat([head12, ch(J.length, 0x4E4F534A), J, ch(B.length, 0x004E4942), B]));
console.log('models/test.glb written');
