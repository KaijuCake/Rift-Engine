# Home scenes

The pictures in `img/homes/` are original scenes built in code (no card art) with Blender's Python package.

```
python3.13 -m venv venv && venv/bin/pip install bpy numpy pillow
g++ -O3 -fopenmp -ffast-math kuwa.cpp -o kuwa
venv/bin/python fury.py L K 2070 36   # scene, L wide or P tall, pass, width, samples
```

Each view needs four passes: `K` plain weather light (the site tints it with the second domain's color), `F` the place's
own light, `S` the surge for a player one point from winning, `Z` depth. `final.py fury L 2070` then adds haze, glow and
the paint filter and writes `sky`, `fire` and `surge` webp files. Paths at the top of the scripts point at the folder
they were first run in.

To see a scene on the board: `?debug&demo=home&me=Fury,Mind&op=Calm,Chaos&pts=7`.
