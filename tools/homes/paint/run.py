import sys, time, cv2, numpy as np, importlib
from brush import *
name, shape = sys.argv[1], sys.argv[2]; mode = sys.argv[3] if len(sys.argv) > 3 else 'full'
t = time.time(); k, S, wander = importlib.import_module(name).scene(shape); print('scene', round(time.time() - t, 1))
sv = lambda p, a: cv2.imwrite(p, (np.clip(a, 0, 1)[..., ::-1] * 255 + .5).astype(np.uint8))
sv(f'out/{name}-{shape}-under.png', k.final())
if mode == 'full':
    a = paint([np.clip(k.img, 0, 1), np.clip(k.em, 0, 1)], k.detail, wander=wander); print('painted', round(time.time() - t, 1)); b, e = canvas_grain(a[..., :3]), a[..., 3:6]
    def grade(x, p, sat, tint): # deeper darks, richer color, warm or cool lights
        x = np.clip(x, 0, 1) ** p; g = x.mean(-1, keepdims=True); return np.clip(g + (x - g) * sat, 0, 1) * (1 - (1 - np.array(tint, np.float32)) * ss(.15, .6, g))
    G = dict(fury=(1.12, 1.18, (1.0, .93, .72)), calm=(1.10, 1.10, (.94, 1.0, .98)), mind=(1.12, 1.02, (.95, .97, 1.0)), body=(1.12, 1.12, (1.0, .97, .80)), chaos=(1.12, 1.16, (1.0, .95, 1.0)), order=(1.12, 1.10, (1.0, .97, .88)))[name]; b, e = grade(b, *G), grade(e, G[0], G[1], (1, 1, 1))
    sv(f'out/{name}-{shape}-base.png', b); sv(f'out/{name}-{shape}-glow.png', e); sv(f'out/{name}-{shape}-surge.png', S); sv(f'out/{name}-{shape}-final.png', 1 - (1 - b) * (1 - e))
