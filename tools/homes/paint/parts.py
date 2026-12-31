"""Shared pieces for the scenes: swirling skies, cloud banks, leaf clumps, lightning, round towers, small lights."""
from brush import *
from scipy.interpolate import splprep, splev

def rot(k, cx, cy, tw, sy=1., r0=120.): # where each spot lands once the sky has been stirred around a point
    dx, dy = k.x - cx, (k.y - cy) / sy; r = np.hypot(dx, dy) + 1; a = np.arctan2(dy, dx) + tw * np.log(r / r0 + .25); return (cx + r * np.cos(a)).astype(np.float32), (cy + r * np.sin(a)).astype(np.float32), r, a
def stir(k, im, cx, cy, tw, sy=1., r0=120.):
    X, Y, _, _ = rot(k, cx, cy, tw, sy, r0); return cv2.remap(im, X, Y, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT)

def puffs(k, L, pal, light, seed, em=0., gain=(.25, 1.), reach=500., soft=.34, wob=.55, fade=1.): # rolling cloud, one puff at a time
    N = k.noise(70, 5, seed) - .5; N2 = k.noise(26, 4, seed + 1) - .5; C = pal
    for x, y, R in L:
        x0, x1, y0, y1 = max(0, int(x - R * 1.5)), min(k.w, int(x + R * 1.5)), max(0, int(y - R * 1.3)), min(k.h, int(y + R * 1.3))
        if x1 <= x0 or y1 <= y0: continue
        X, Y = k.x[y0:y1, x0:x1], k.y[y0:y1, x0:x1]; n, n2 = N[y0:y1, x0:x1], N2[y0:y1, x0:x1]; u, v = (X - x) / (R * 1.15), (Y - y) / R; d = np.sqrt(u * u + v * v) + n * wob * 1.6 + n2 * .35
        a = ss(1., 1. - soft, d) * fade; tx, ty = light[0] - x, light[1] - y; l = math.hypot(tx, ty) + 1; q = gain[0] + (gain[1] - gain[0]) / (1 + (l / reach) ** 2)
        f = np.clip((.46 + .46 * (u * tx + v * ty) / l + n2 * .5 + n * .3) * q * 1.35, 0, 1); c = ramp(f, C); A = a[..., None]
        k.img[y0:y1, x0:x1] = k.img[y0:y1, x0:x1] * (1 - A) + c * A; k.em[y0:y1, x0:x1] = k.em[y0:y1, x0:x1] * (1 - A) + c * (ss(.55, 1., f) * em)[..., None] * A

def bank(k, y, h, R, seed, x0=None, x1=None, n=None, skip=None): # puffs heaped along a line, back to front
    r = np.random.default_rng(seed); x0 = -R if x0 is None else x0; x1 = k.w + R if x1 is None else x1; n = n or int((x1 - x0) / R * 3.2); L = []
    for i in range(n):
        x = r.uniform(x0, x1); t = r.random(); q = R * r.uniform(.45, 1.15); yy = y + t * h - (0 if skip is None else skip(x)); L.append((x, yy, q * (.75 + .5 * t)))
    return sorted(L, key=lambda t: t[1])

def dabs(k, clumps, pal, light, seed, size=1., per=30, em=0., ang=None, lift=.0): # leaf clumps, each leaf a small touch of the brush
    rr = np.random.default_rng(seed); C = [hexc(c) for c in pal]; k.img = np.ascontiguousarray(k.img.astype(np.float32)); k.em = np.ascontiguousarray(k.em.astype(np.float32)); mk = np.zeros((k.h, k.w), np.float32); D = []
    for x, y, R, tone in clumps:
        tx, ty = light[0] - x, light[1] - y; l = math.hypot(tx, ty) + 1; tx, ty = tx / l, ty / l
        for _ in range(int(per * (R / (30 * size)) ** 1.2) + 6):
            a = rr.random() * 6.283; g = R * math.sqrt(rr.random()); px, py = x + math.cos(a) * g * 1.25, y + math.sin(a) * g * .8; f = .5 + .5 * ((px - x) * tx + (py - y) * ty) / R; t = min(1, max(0, tone * .72 + (f - .5) * .62 + rr.normal(0, .07) + lift)); u = t * (len(C) - 1); i = min(int(u), len(C) - 2); c = C[i] * (1 - u + i) + C[i + 1] * (u - i)
            D.append((px, py, rr.uniform(3.2, 8.5) * size * (1.25 - .4 * t), rr.uniform(1.8, 3.8) * size, (math.degrees(math.atan2(py - y, px - x)) if ang is None else ang) + rr.normal(0, 35), c, max(0, t - .72) * em))
    for px, py, a, b, an, c, e in D:
        p = ((int(px * 16), int(py * 16)), (max(8, int(a * 16)), max(8, int(b * 16))), an, 0, 360)
        cv2.ellipse(k.img, *p, tuple(float(v) for v in c), -1, cv2.LINE_AA, 4); cv2.ellipse(k.em, *p, tuple(float(v * e) for v in c), -1, cv2.LINE_AA, 4); cv2.ellipse(mk, *p, 1., -1, cv2.LINE_AA, 4)
    return mk

def bolt(k, a, b, seed, wd=2, core='#fff0ff', halo='#c060ff', s=1., jit=.16, kids=5, power=1.):
    r = np.random.default_rng(seed); m = np.zeros((k.h, k.w), np.uint8)
    def line(p, q, j, dep): 
        P = [np.array(p, float), np.array(q, float)]
        for o in range(6):
            Q = [P[0]]
            for u, v in zip(P[:-1], P[1:]): d = v - u; Q += [(u + v) / 2 + np.array([-d[1], d[0]]) * r.normal(0, j), v]
            P = Q
        return P
    def draw(P, w, val): cv2.polylines(m, [np.int32(np.array(P) * 16)], False, val, w, cv2.LINE_AA, 4)
    M = line(a, b, jit, 0); draw(M, max(1, round(wd * s)), 255); D = np.array(b, float) - np.array(a, float); L = np.hypot(*D)
    for i in range(kids):
        j = r.integers(len(M) // 8, len(M) * 7 // 8); an = math.atan2(D[1], D[0]) + r.choice([-1, 1]) * r.uniform(.35, .95); l = L * r.uniform(.16, .42); P = line(M[j], M[j] + np.array([math.cos(an), math.sin(an)]) * l, jit * 1.1, 1); draw(P, 1, 170)
        if r.random() < .6: j2 = len(P) // 2; draw(line(P[j2], P[j2] + np.array([math.cos(an + .5), math.sin(an + .5)]) * l * .5, jit, 2), 1, 110)
    f = m.astype(np.float32) / 255; k.glow(cv2.GaussianBlur(f, (0, 0), 34 * s) * 9 * power, halo, .55); k.glow(cv2.GaussianBlur(f, (0, 0), 7 * s) * 3 * power, halo, .9); k.glow(cv2.GaussianBlur(f, (0, 0), .8) * 1.5, core, 1.); return f

def tower(k, x, y0, y1, w0, w1=None, lean=0.): # a round shaft standing from y1 up to y0; returns its mask and surface directions
    w1 = w0 if w1 is None else w1; t = (k.y - y0) / (y1 - y0); w = w0 + (w1 - w0) * np.clip(t, 0, 1); u = (k.x - x - lean * (1 - t) * (y1 - y0)) / w; v = np.clip(u, -.95, .95)
    m = np.clip((1 - np.abs(u)) * w + .5, 0, 1) * np.clip(k.y - y0 + .5, 0, 1) * np.clip(y1 - k.y + .5, 0, 1); return m, np.stack([v / np.sqrt(1 - v * v), 0 * v], -1).astype(np.float32), u
def dome(k, x, y, R, q=1.): # half a ball resting on y
    u, v = (k.x - x) / R, (k.y - y) / (R * q); d = np.sqrt(u * u + v * v); m = np.clip((1 - d) * R + .5, 0, 1) * np.clip(y - k.y + .5, 0, 1); z = np.sqrt(np.clip(1 - d * d, .06, 1)); return m, np.stack([u / z, v / z], -1).astype(np.float32), u, v
def smooth(p, n=90, closed=False):
    p = np.array(p, float); tck, _ = splprep([p[:, 0], p[:, 1]], s=0, k=3, per=closed); return np.stack(splev(np.linspace(0, 1, n), tck), 1)
def ridge(k, xs, ys, amp, size, seed, floor):
    x = np.arange(-20, k.w + 21, 3.); y = np.interp(x, xs, ys); r = np.random.default_rng(seed)
    for o in range(5): g = r.random(int(k.w / size * 2 ** o) + 6) - .5; y = y + np.interp(x / size * 2 ** o, np.arange(len(g)), g) * amp * 2 / 1.75 ** o
    return np.concatenate([np.stack([x, y], 1), [[k.w + 20, floor], [-20, floor]]])
def rays(k, x, y, seed, r=330., near=20., far=220., n=90, lo=.42, hi=.85):
    rr = np.random.default_rng(seed); an = np.arctan2(k.y - y, k.x - x); rb = rr.random(n); rb = sum(np.roll(rb, q) * w for q, w in ((-2, .1), (-1, .22), (0, .36), (1, .22), (2, .1))); q = np.interp(an, np.linspace(-np.pi, np.pi, n + 1), np.append(rb, rb[0])); return ss(lo, hi, q) * k.fall(x, y, r) * ss(near, far, np.hypot(k.x - x, k.y - y))
def dots(k, P, r0, r1, seed, val=(.4, 1.)):
    rr = np.random.default_rng(seed); e = np.zeros((k.h, k.w), np.float32)
    for x, y in P: cv2.circle(e, (int(x * 8), int(y * 8)), max(2, int(rr.uniform(r0, r1) * 8)), float(rr.uniform(*val)), -1, cv2.LINE_AA, 3)
    return e
def rect(k, x, y, w, h, m=None): # tiny lit window
    a = np.zeros((k.h, k.w), np.uint8) if m is None else m; cv2.rectangle(a, (int((x - w / 2) * 16), int((y - h / 2) * 16)), (int((x + w / 2) * 16), int((y + h / 2) * 16)), 255, -1, cv2.LINE_AA, 4); return a
def crag(k, pts, seed, pal, lights, s, rimto, rimc, size=84, sx=.55, sy=1.9, rimw=5, rims=.8): # near rock
    m = k.rough(k.poly(pts), 10 * s, 44 * s, seed); n, cr, v = k.facets(size * s, seed + 1, sx, sy, tilt=1.1); n2, c2, _ = k.facets(size * .36 * s, seed + 2, sx, sy * .9, tilt=.9); k.solid(m, n * .9 + n2 * .45, pal, lights, crack=.3 + .7 * cr * (.65 + .35 * c2), val=v); k.glow(k.rim(m, *rimto, rimw * s, seed + 3) * rims, rimc, .9); return m
def vignette(k, cx, cy=.45, a=.34): v = 1 - a * ss(.55, 1.15, np.hypot((k.x - cx * .5 - k.w * .25) / (k.w * .62), (k.y - k.h * cy) / (k.h * .75))); k.img *= v[..., None]; k.em *= (v ** .5)[..., None]
