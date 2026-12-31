"""A small painting kit: noise, soft shapes, lit rock and cloud, and a brush that repaints a picture stroke by stroke."""
import numpy as np, cv2, math
from numba import njit
from scipy.spatial import cKDTree

def hexc(s): return np.array([int(s[i:i+2], 16) for i in (1, 3, 5)], np.float32) / 255
def ss(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def mix(a, b, t):
    t = np.asarray(t, np.float32)
    if t.ndim == 2: t = t[..., None]
    return a * (1 - t) + b * t
def ramp(t, cols):
    P = np.stack([hexc(c) for c in cols]); u = np.clip(t, 0, 1) * (len(P) - 1); i = np.minimum(u.astype(int), len(P) - 2); f = (u - i)[..., None]
    f = f * f * (3 - 2 * f) * .5 + f * .5
    return (P[i] * (1 - f) + P[i + 1] * f).astype(np.float32)

class Kit:
    def __init__(k, w, h, seed=1):
        k.w, k.h = w, h; k.y, k.x = np.mgrid[0:h, 0:w].astype(np.float32); k.rng = np.random.default_rng(seed)
        k.img = np.zeros((h, w, 3), np.float32); k.em = np.zeros((h, w, 3), np.float32); k.detail = np.zeros((h, w), np.float32)
    # ---- noise in 0..1, about .5
    def noise(k, size, oct=4, seed=0, sx=1., sy=1., gain=.5, ridge=False):
        out = np.zeros((k.h, k.w), np.float32); a = 1.; tot = 0; r = np.random.default_rng(seed * 7919 + 13)
        for o in range(oct):
            cx, cy = max(2., size * sx / 2 ** o), max(2., size * sy / 2 ** o)
            gw, gh = int(k.w / cx) + 4, int(k.h / cy) + 4
            g = r.random((gh, gw)).astype(np.float32)
            M = np.array([[cx, 0, -cx * (1 + r.random())], [0, cy, -cy * (1 + r.random())]], np.float32)
            n = cv2.warpAffine(g, M, (k.w, k.h), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REFLECT)
            if ridge: n = 1 - np.abs(n * 2 - 1)
            out += n * a; tot += a; a *= gain
        return out / tot
    def remap(k, im, dx, dy): return cv2.remap(im, k.x + dx.astype(np.float32), k.y + dy.astype(np.float32), cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
    def rough(k, m, amp, size, seed): # uneven, hand-made edges
        return k.remap(m, (k.noise(size, 4, seed) - .5) * 2 * amp, (k.noise(size, 4, seed + 1) - .5) * 2 * amp)
    # ---- shapes
    def poly(k, pts, soft=0):
        m = np.zeros((k.h, k.w), np.uint8); P = pts if isinstance(pts, list) and isinstance(pts[0], np.ndarray) and pts[0].ndim == 2 else [np.array(pts)]
        for p in P: cv2.fillPoly(m, [np.round(np.asarray(p, float) * 16).astype(np.int32)], 255, cv2.LINE_AA, 4)
        m = m.astype(np.float32) / 255
        return cv2.GaussianBlur(m, (0, 0), soft) if soft else m
    def blob(k, x, y, rx, ry=None, p=1.): # soft round falloff, 1 in the middle
        d = np.sqrt(((k.x - x) / rx) ** 2 + ((k.y - y) / (ry or rx)) ** 2); return np.clip(1 - d, 0, 1) ** p
    def fall(k, x, y, r, ry=None): return 1 / (1 + ((k.x - x) / r) ** 2 + ((k.y - y) / (ry or r)) ** 2)
    # ---- laying paint
    def put(k, m, col, em=None):
        a = m[..., None]; k.img = k.img * (1 - a) + col * a; k.em = k.em * (1 - a) + (0 if em is None else em * a)
    def haze(k, m, col, em=0.):
        a = np.clip(m, 0, 1)[..., None]; c = hexc(col) if isinstance(col, str) else col
        k.img = k.img * (1 - a) + c * a; k.em = k.em * (1 - a * .8) + c * a * em
    def glow(k, m, col, s=1.):
        c = hexc(col) if isinstance(col, str) else col; k.em = 1 - (1 - k.em) * (1 - np.clip(m[..., None] * c * s, 0, 1))
    # ---- surface directions
    def facets(k, size, seed, sx=1., sy=1., tilt=.9, wob=.17): # chiselled planes: every cell leans its own way
        r = np.random.default_rng(seed); cx, cy = size * sx, size * sy; gw, gh = int(k.w / cx) + 5, int(k.h / cy) + 5
        gx, gy = np.meshgrid(np.arange(gw) - 2., np.arange(gh) - 2.); P = np.stack([gx + r.random(gx.shape), gy + r.random(gx.shape)], -1).reshape(-1, 2)
        wx, wy = (k.noise(size * 1.6, 3, seed + 5) - .5) * wob * 4, (k.noise(size * 1.6, 3, seed + 6) - .5) * wob * 4
        Q = np.stack([k.x / cx + wx, k.y / cy + wy], -1).reshape(-1, 2); d, i = cKDTree(P).query(Q, 2, workers=-1)
        an = r.random(len(P)) * 6.283; t = tilt * np.sqrt(r.random(len(P)))
        n = np.stack([np.cos(an) * t, np.sin(an) * t * .8 - .15], -1)[i[:, 0]].reshape(k.h, k.w, 2).astype(np.float32)
        crack = np.clip((d[:, 1] - d[:, 0]) * 5, 0, 1).reshape(k.h, k.w).astype(np.float32); val = r.random(len(P))[i[:, 0]].reshape(k.h, k.w).astype(np.float32)
        return n, crack, val
    def slope(k, hgt, s=1.): return np.stack([-cv2.Sobel(hgt, cv2.CV_32F, 1, 0, scale=.125 * s), -cv2.Sobel(hgt, cv2.CV_32F, 0, 1, scale=.125 * s)], -1)
    def puff(k, m, R): # a rounded-over form
        d = cv2.distanceTransform((m > .5).astype(np.uint8), cv2.DIST_L2, 5); t = np.clip(d / R, 0, 1); return cv2.GaussianBlur(np.sqrt(1 - (1 - t) ** 2) * R, (0, 0), max(1, R * .08))
    def rim(k, m, dx, dy, wid, seed=3): # light catching the edge that faces (dx,dy), broken here and there
        L = math.hypot(dx, dy); b = cv2.GaussianBlur(m, (0, 0), max(.6, wid * .35)); s = cv2.warpAffine(b, np.float32([[1, 0, -dx / L * wid], [0, 1, -dy / L * wid]]), (k.w, k.h), borderMode=cv2.BORDER_REPLICATE)
        return np.clip(m - s, 0, 1) * ss(.42, .66, k.noise(wid * 16, 4, seed)) * m
    def solid(k, m, n, pal, lights, depth=0., crack=None, val=None, amb=(.0, -1.), occ=None, em=None, tone=.0):
        """Paint a lit form: a shadow family and a light family with a clear edge between them, as a painter blocks it in."""
        dark, mid, lit = [hexc(c) for c in pal]; nz = 1 / np.sqrt(1 + (n ** 2).sum(-1)); nx, ny = n[..., 0] * nz, n[..., 1] * nz
        sky = np.clip(.5 + .5 * (nx * amb[0] + ny * amb[1]), 0, 1); c = mix(np.broadcast_to(dark, k.img.shape), mid, sky * .75 + tone)
        if val is not None: c = c * (.86 + .28 * val[..., None])
        E = np.zeros_like(c)
        for L in lights:
            dx, dy, dz = L['x'] - k.x, L['y'] - k.y, L.get('z', 80.) + 0 * k.x; d = np.sqrt(dx * dx + dy * dy + dz * dz); lam = (nx * dx + ny * dy + nz * dz) / d
            q = ss(L.get('lo', .08), L.get('hi', .62), lam) * L.get('s', 1.) / (1 + (d / L['r']) ** 2); col = hexc(L['c'])
            c = c + mix(lit, col, .55) * (q * (1 - L.get('em', 0)))[..., None]; E += col * (q * L.get('em', 0))[..., None]
        if crack is not None: c = c * (.55 + .45 * crack[..., None]); E = E * (.5 + .5 * crack[..., None])
        if occ is not None: c = c * occ[..., None]; E = E * occ[..., None]
        if em is not None: E = E + em
        k.put(m, np.clip(c, 0, 1), np.clip(E, 0, 1))
    def clouds(k, size, seed, light, sy=.55, warp=1.2, step=26):
        wx, wy = (k.noise(size * 1.3, 4, seed + 1) - .5) * size * warp, (k.noise(size * 1.3, 4, seed + 2, sy=.7) - .5) * size * warp * .6
        d = cv2.remap(k.noise(size, 6, seed, sy=sy, gain=.55), k.x + wx.astype(np.float32), k.y + wy.astype(np.float32), cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT); dx, dy = light[0] - k.x, light[1] - k.y; L = np.sqrt(dx * dx + dy * dy) + 1
        lit = d - k.remap(cv2.GaussianBlur(d, (0, 0), 4), dx / L * step, dy / L * step); return d, np.clip(.5 + lit * 3.2, 0, 1)
    def final(k): return 1 - (1 - np.clip(k.img, 0, 1)) * (1 - np.clip(k.em, 0, 1))

# ---------------------------------------------------------------- the brush
@njit(cache=True, fastmath=True)
def _strokes(can, tone, S, tex, tw, tl):
    H, W, C = can.shape
    for s in range(S.shape[0]):
        x0, y0, th, L, R, cu, op = S[s, 0], S[s, 1], S[s, 2], S[s, 3], S[s, 4], S[s, 5], S[s, 6]; ti = int(S[s, 7]); c, q = math.cos(th), math.sin(th)
        bx = abs(c) * L + abs(q) * (R + abs(cu) * L * L) + 1; by = abs(q) * L + abs(c) * (R + abs(cu) * L * L) + 1
        for y in range(max(0, int(y0 - by)), min(H, int(y0 + by) + 2)):
            for x in range(max(0, int(x0 - bx)), min(W, int(x0 + bx) + 2)):
                dx, dy = x - x0, y - y0; u = (dx * c + dy * q) / L
                if u < -1 or u > 1: continue
                v = ((-dx * q + dy * c) - cu * (u * L) ** 2) / R
                if v < -1 or v > 1: continue
                t = tex[ti, min(tl - 1, int((u + 1) * .5 * tl)), min(tw - 1, int((v + 1) * .5 * tw))]
                a = op * min(1., max(0., t - max(0., u) ** 3 * .55) * 1.7); e = 1 - abs(v)
                a *= min(1., e * R * .8) * min(1., (1 - u) * L * .25) * min(1., (1 + u) * L * .5)
                if a <= .003: continue
                b = 1 + (t - .62) * .16
                for ch in range(C): can[y, x, ch] += (S[s, 8 + ch] * b - can[y, x, ch]) * a
    return can

def bristles(n=24, tw=48, tl=96, seed=5):
    r = np.random.default_rng(seed); T = np.zeros((n, tl, tw), np.float32)
    for i in range(n):
        a = cv2.GaussianBlur(r.random((tl, tw)).astype(np.float32), (0, 0), sigmaX=.8, sigmaY=14); a = (a - a.min()) / (np.ptp(a) + 1e-6)
        b = cv2.GaussianBlur(r.random((tl, tw)).astype(np.float32), (0, 0), sigmaX=3, sigmaY=30); b = (b - b.min()) / (np.ptp(b) + 1e-6)
        T[i] = .34 + .5 * a + .3 * b
    return T
TEX = bristles()

def flow(g, s): # which way the brush should travel: along edges, never across
    gx, gy = cv2.Sobel(g, cv2.CV_32F, 1, 0, ksize=3), cv2.Sobel(g, cv2.CV_32F, 0, 1, ksize=3); B = lambda a: cv2.GaussianBlur(a, (0, 0), s)
    E, F, G = B(gx * gx), B(gx * gy), B(gy * gy); th = .5 * np.arctan2(2 * F, E - G) + math.pi / 2; coh = np.sqrt((E - G) ** 2 + 4 * F * F) / (E + G + 1e-5); return th, coh

def paint(layers, detail, sizes=(30, 16, 8, 4, 2.2), seed=9, wander=None, tol=.055, keep=.25):
    """Repaint a stack of pictures (channels side by side) with one shared set of strokes, big brushes first."""
    r = np.random.default_rng(seed); src = np.concatenate(layers, -1).astype(np.float32); H, W, C = src.shape
    look = (1 - (1 - src[..., :3]) * (1 - src[..., 3:6])) if C >= 6 else src[..., :3]; gray = cv2.cvtColor(look, cv2.COLOR_RGB2GRAY); can = cv2.GaussianBlur(src, (0, 0), 12)
    for k, R in enumerate(sizes):
        ref = cv2.GaussianBlur(src, (0, 0), max(.6, R * .32)); rl = cv2.GaussianBlur(look, (0, 0), max(.6, R * .32)); th, coh = flow(cv2.GaussianBlur(gray, (0, 0), max(1, R * .3)), R * 1.1 + 2)
        st = R * (.8 if k == 0 else .72); gx, gy = np.meshgrid(np.arange(0, W + st, st), np.arange(0, H + st, st)); n = gx.size
        x = np.clip(gx.ravel() + r.normal(0, st * .45, n), 0, W - 1); y = np.clip(gy.ravel() + r.normal(0, st * .45, n), 0, H - 1); xi, yi = x.astype(int), y.astype(int)
        t = th[yi, xi]; co = coh[yi, xi]
        if wander is not None: a = wander[yi, xi]; t = np.where(co < .45, a, t)
        t = t + r.normal(0, .16 + .3 * (1 - co), n); L = R * (1.6 + 2.6 * co + r.random(n) * 1.6)
        at = lambda px, py: rl[np.clip(py, 0, H - 1).astype(int), np.clip(px, 0, W - 1).astype(int)]
        c0, s0, c = np.cos(t), np.sin(t), rl[yi, xi]; ok = np.ones(n, bool)
        if k: # keep a stroke inside its own shape: shorten it, or leave the spot to a smaller brush
            for f in (1., .66, .4): 
                e = np.maximum(np.abs(at(x + c0 * L * f, y + s0 * L * f) - c).max(-1), np.abs(at(x - c0 * L * f, y - s0 * L * f) - c).max(-1)); L = np.where(e > tol * 2.2, L * .72, L)
            side = np.maximum(np.abs(at(x - s0 * R * .8, y + c0 * R * .8) - c).max(-1), np.abs(at(x + s0 * R * .8, y - c0 * R * .8) - c).max(-1)); ok = side < tol * (2.6 if k < len(sizes) - 1 else 9)
            now = can[yi, xi]; look1 = (1 - (1 - now[:, :3]) * (1 - now[:, 3:6])) if C >= 6 else now[:, :3]; err = np.abs(look1 - c).max(-1)
            ok &= (err > tol * (.55 + .5 * (1 - detail[yi, xi]))) | (r.random(n) < (.25 if k < 3 else .06 + .3 * detail[yi, xi]))
        col = ref[yi, xi]; j = 1 + r.normal(0, .035, (n, 1)); col = col * j; col[:, :3] += r.normal(0, .008, (n, 3)) * (1 - k * .15)
        S = np.column_stack([x, y, t, L, np.full(n, R) * r.uniform(.75, 1.2, n), r.normal(0, .10, n) / np.maximum(L, 1), r.uniform(.72, .95, n), r.integers(0, len(TEX), n), col]).astype(np.float32)[ok]
        r.shuffle(S); can = _strokes(can, 0, S, TEX, TEX.shape[2], TEX.shape[1])
    d = (keep * (.35 + .65 * detail))[..., None]; can = can * (1 - d) + src * d
    return np.clip(can, 0, 1)

def canvas_grain(a, seed=2, s=.02):
    r = np.random.default_rng(seed); n = cv2.GaussianBlur(r.normal(0, 1, a.shape[:2]).astype(np.float32), (0, 0), .8); return np.clip(a * (1 + n[..., None] * s), 0, 1)
