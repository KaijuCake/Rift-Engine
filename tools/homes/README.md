# Home scenes

Flat vector illustrations for the places behind each base and hand. All shapes are our own: no card art, no image generator.

- `lib.mjs` small drawing kit. Every shape is placed once and lands in three pictures at the same depth: `base` (the scene), `glow` (only its own light, on black) and `surge` (extra light one point from winning, on black).
- `fury.mjs`, `calm.mjs` one place each, with a `wide()` and a `tall()` picture.
- `node build.mjs fury wide` writes SVG and PNG to `out/`. `node webp.mjs ../../img/homes` writes the pictures the site loads. Both need `sharp`.

The same shapes are editable layers in the Figma file "Rift Engine home scenes". If a picture is changed there, export its layers (Scene, Own light, One point from winning) as SVG, render them to `out/` under the same names, then run `webp.mjs`.

`homes.js` relights `base` in the browser with the second domain's palette and adds `glow` and `surge` on top.

The earlier 3D version (Blender) is on the branch `claude/home-scenes-3d`.
