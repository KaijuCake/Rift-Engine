"""python3 nexus_run.py wide-dusk : paints one home page picture and writes img/sky/<key>.webp (the scene) and <key>-glow.webp (only its own light, half size)."""
import sys, time, os, cv2, numpy as np
from brush import *
import nexus
key = sys.argv[1]; out = sys.argv[2] if len(sys.argv) > 2 else 'out'; os.makedirs(out, exist_ok=True); t = time.time(); k, _, _ = nexus.scene(key); print(key, 'scene', round(time.time() - t), flush=True)
a = paint([np.clip(k.img, 0, 1), np.clip(k.em, 0, 1)], k.detail, sizes=(26, 13, 7, 3.6, 2.), keep=.34); b, e = canvas_grain(a[..., :3], s=.016), a[..., 3:6]
def grade(x, p, sat): x = np.clip(x, 0, 1) ** p; g = x.mean(-1, keepdims=True); return np.clip(g + (x - g) * sat, 0, 1)
P, S = dict(dawn=(1.10, 1.10), day=(1.10, 1.08), dusk=(1.12, 1.10), night=(1.08, 1.10))[key.split('-')[1]]; b, e = grade(b, P, S), grade(e, P, 1.1)
f = 1 - (1 - b) * (1 - e * .88); w = lambda p, im, q: cv2.imwrite(p, (np.clip(im, 0, 1)[..., ::-1] * 255 + .5).astype(np.uint8), [cv2.IMWRITE_WEBP_QUALITY, q])
w(f'{out}/{key}.webp', f, 82); H, W = e.shape[:2]; w(f'{out}/{key}-glow.webp', cv2.resize(e, (W // 2, H // 2), interpolation=cv2.INTER_AREA), 74); print(key, 'done', round(time.time() - t), flush=True)
