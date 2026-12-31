import sharp from 'sharp'; import fs from 'fs';
const [, , name, ...views] = process.argv; const M = await import('./' + name + '.mjs'); fs.mkdirSync('out', { recursive: true });
for (const v of views.length ? views : ['wide', 'tall']) {
  const A = M[v](), png = {}; for (const [k, n] of [['b', 'base'], ['g', 'glow'], ['s', 'surge']]) { const s = A.svg(k); fs.writeFileSync(`out/${name}-${v}-${n}.svg`, s); png[n] = await sharp(Buffer.from(s)).flatten({ background: '#000' }).png().toBuffer(); fs.writeFileSync(`out/${name}-${v}-${n}.png`, png[n]); }
  console.log(name, v, 'paths', A.b.length, 'KB', ['base', 'glow', 'surge'].map(n => Math.round(fs.statSync(`out/${name}-${v}-${n}.svg`).size / 1024)).join('/'));
  await sharp(png.base).composite([{ input: png.glow, blend: 'screen' }]).png().toFile(`out/${name}-${v}-one.png`);
  await sharp(png.base).composite([{ input: png.glow, blend: 'screen' }, { input: png.surge, blend: 'screen' }]).png().toFile(`out/${name}-${v}-near.png`);
}
