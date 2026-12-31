# Home scenes

`paint/` makes the pictures the site shows, one place per domain: Fury (a mountain-sized sword chained in a volcano), Calm (the oldest tree, in still water), Mind (an observatory turning its rings around a captured star), Body (a stone fist risen from a jungle temple), Chaos (a black ship thrown up a wave, over crooked docks) and Order (a white citadel before the sun). `parts.py` holds the pieces they share.
Each scene is laid in by hand-placed shapes, lit from one strong source, then repainted stroke by stroke (`brush.py`).
Needs Python with numpy, scipy, opencv-python-headless and numba.

    mkdir -p out && python3 run.py fury wide      # any place, wide or tall; writes out/*-{base,glow,surge,final}.png

The home page picture is `nexus.py` in the same folder: one place at four times of day. `python3 nexus_run.py wide-dusk ../../../img/sky` paints one (wide or tall, dawn, day, dusk or night; about two minutes each) and saves it as webp.

Save base (quality 84), glow (80) and a half-size surge (72) as webp in `img/homes/`.

The earlier flat version, also kept as layers in Figma, is made by the .mjs files here:

Flat vector illustrations for the places behind each base and hand. All shapes are our own: no card art, no image generator.

- `lib.mjs` small drawing kit. Every shape is placed once and lands in three pictures at the same depth: `base` (the scene), `glow` (only its own light, on black) and `surge` (extra light one point from winning, on black).
- `fury.mjs`, `calm.mjs` one place each, with a `wide()` and a `tall()` picture.
- `node build.mjs fury wide` writes SVG and PNG to `out/`. `node webp.mjs ../../img/homes` writes the pictures the site loads. Both need `sharp`.

The same shapes are editable layers in the Figma file "Rift Engine home scenes". If a picture is changed there, export its layers (Scene, Own light, One point from winning) as SVG, render them to `out/` under the same names, then run `webp.mjs`.

`homes.js` relights `base` in the browser with the second domain's palette and adds `glow` and `surge` on top.

The earlier 3D version (Blender) is on the branch `claude/home-scenes-3d`.
