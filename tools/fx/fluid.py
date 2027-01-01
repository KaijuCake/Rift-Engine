"""Fire, smoke and shockwaves: a small fluid solver whose frames are then repainted stroke by stroke."""
from shade import *
from numba import njit, prange

@njit(cache=True, fastmath=True, parallel=True)
def adv(q, u, v, dt):
    H, W = q.shape; o = np.empty_like(q)
    for y in prange(H):
        for x in range(W):
            fx = min(max(x - dt * u[y, x], 0.), W - 1.001); fy = min(max(y - dt * v[y, x], 0.), H - 1.001); i, j = int(fx), int(fy); a, b = fx - i, fy - j
            o[y, x] = (q[j, i] * (1 - a) + q[j, i + 1] * a) * (1 - b) + (q[j + 1, i] * (1 - a) + q[j + 1, i + 1] * a) * b
    return o
@njit(cache=True, fastmath=True)
def project(u, v, div0, it, p):
    H, W = u.shape
    for _ in range(it):
        for s in range(2):
            for y in range(1, H - 1):
                for x in range(1 + (y + s) % 2, W - 1, 2):
                    d = .5 * (u[y, x + 1] - u[y, x - 1] + v[y + 1, x] - v[y - 1, x]) - div0[y, x]; r = (p[y, x - 1] + p[y, x + 1] + p[y - 1, x] + p[y + 1, x] - d) * .25; p[y, x] += 1.7 * (r - p[y, x])
    for y in range(1, H - 1):
        for x in range(1, W - 1): u[y, x] -= .5 * (p[y, x + 1] - p[y, x - 1]); v[y, x] -= .5 * (p[y + 1, x] - p[y - 1, x])
def curl_push(u, v, e, dt):
    w = np.gradient(v, axis=1) - np.gradient(u, axis=0); a = np.abs(w); gx, gy = np.gradient(a, axis=1), np.gradient(a, axis=0); l = np.hypot(gx, gy) + 1e-5; u += e * gy / l * w * dt; v -= e * gx / l * w * dt
class Fluid:
    def __init__(f, W, H, seed=1): f.W, f.H = W, H; f.u = np.zeros((H, W)); f.v = np.zeros((H, W)); f.T = np.zeros((H, W)); f.D = np.zeros((H, W)); f.p = np.zeros((H, W)); f.y, f.x = np.mgrid[0:H, 0:W].astype(float); f.k = np.random.default_rng(seed); f.div = np.zeros((H, W))
    def noise(f, s): n = cv2.GaussianBlur(f.k.random((f.H, f.W)), (0, 0), s); return (n - n.mean()) / n.std()
    def step(f, dt=1., buoy=.0, curl=.3, cool=.985, fade=.99, it=40, drag=1.):
        f.v -= buoy * f.T * dt; curl_push(f.u, f.v, curl, dt); f.u *= drag; f.v *= drag; project(f.u, f.v, f.div, it, f.p); u, v = f.u.copy(), f.v.copy(); f.u, f.v, f.T, f.D = adv(u, u, v, dt), adv(v, u, v, dt), adv(f.T, u, v, dt) * cool, adv(f.D, u, v, dt) * fade
def heat(T, D, lit=(-.5, -.8), smoke=.34, k=3.2, hot=1.):
    """One value plane: low = smoke shaded by a light from above, high = fire; plus how solid it is."""
    A = 1 - np.exp(-np.clip(D, 0, None) * k - np.clip(T, 0, None) * k * .8); d = cv2.GaussianBlur(np.minimum(D + T * .5, 1.4), (0, 0), 1.6); gx, gy = np.gradient(d, axis=1), np.gradient(d, axis=0); L = np.clip(.45 - (gx * -lit[0] + gy * -lit[1]) * 5.5, 0, 1); s = smoke * (.18 + .82 * L)
    h = np.clip(T * hot, 0, 1.25) / 1.25; f = .30 + .70 * h ** .75; m = sm(.03, .22, T); return np.clip(s * (1 - m) + f * m, 0, 1), np.clip(A, 0, 1)
RAMP = ['#0a0608', '#2a1216', '#7a1c10', '#e0501c', '#ffb03a', '#fff6d0']
def brush1(V, A, out, seed=4, sizes=(9, 5, 2.8, 1.7), keep=.2, over=1.6, lo=.10, hi=.8):
    w, h = int(out[0] * over), int(out[1] * over); V, A = [cv2.resize(x.astype(np.float32), (w, h), interpolation=cv2.INTER_CUBIC) for x in (V, A)]; A = np.clip(A, 0, 1); f = V
    for r in (3, 9): b = cv2.GaussianBlur(V * A, (0, 0), r) / (cv2.GaussianBlur(A, (0, 0), r) + 1e-3); f = np.where(A > .12, f, b)
    f = np.clip(f, 0, 1).astype(np.float32); C = lut(f, RAMP) * (.15 + .85 * A[..., None]); d = np.clip(cv2.GaussianBlur(np.abs(cv2.Laplacian(f * A, cv2.CV_32F)), (0, 0), 3) * 12, 0, 1); o = paint([C, np.zeros_like(C), f[..., None], A[..., None]], d, sizes=sizes, seed=seed, keep=keep); z = [cv2.resize(o[..., 6 + i], tuple(out), interpolation=cv2.INTER_AREA) for i in range(2)]
    return np.clip(z[0], 0, 1), sm(lo, hi, z[1])
def show(fr, cols, path, ramp=RAMP, bg=(.10, .13, .18)):
    im = [lut(v, ramp) * a[..., None] + np.array(bg, np.float32) * (1 - a[..., None]) for v, a in fr]
    while len(im) % cols: im.append(im[0] * 0)
    a = np.vstack([np.hstack(im[i:i + cols]) for i in range(0, len(im), cols)]); cv2.imwrite(path, (a[..., ::-1] * 255).clip(0, 255).astype(np.uint8))

# ---------------------------------------------------------------- billows: smoke and fire built puff by puff, the way they are drawn by hand
def fbm(W, H, size, seed, oct=4, off=(0, 0)):
    r = np.random.default_rng(seed); o = np.zeros((H, W), np.float32); a = 1.; tot = 0
    for k in range(oct):
        c = max(1.5, size / 2 ** k); g = r.random((int(H / c) + 40, int(W / c) + 40)).astype(np.float32); ox, oy = off[0] * (1 + .35 * k) / 1., off[1] * (1 + .35 * k); M = np.array([[c, 0, -c * 12 + ox], [0, c, -c * 12 + oy]], np.float32); o += a * cv2.warpAffine(g, M, (W, H), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REFLECT); tot += a; a *= .52
    return o / tot
def billow(P, W, H, seed, bump=.24, light=(-.45, -.75, .55)):
    """P: puffs as (x, y, z, r, heat). Returns value and cover."""
    y, x = np.mgrid[0:H, 0:W].astype(np.float32); zb = np.full((H, W), -1e9, np.float32); N = np.zeros((H, W, 3), np.float32); ht = np.zeros((H, W), np.float32); n1, n2 = fbm(W, H, W * .10, seed) - .5, fbm(W, H, W * .035, seed + 1, 3) - .5; L = nrm(light); ed = np.zeros((H, W), np.float32)
    for px, py, pz, r, h in P:
        a0, a1, b0, b1 = max(0, int(px - r * 1.35)), min(W, int(px + r * 1.35) + 1), max(0, int(py - r * 1.35)), min(H, int(py + r * 1.35) + 1)
        if a1 <= a0 or b1 <= b0 or r < 1: continue
        X, Y = x[b0:b1, a0:a1] - px, y[b0:b1, a0:a1] - py; q = (n1[b0:b1, a0:a1] * 1.5 + n2[b0:b1, a0:a1] * .8) * bump * 2; R = r * (1 + q); d = np.hypot(X, Y); inn = d < R; z = np.sqrt(np.clip(R * R - d * d, 0, None)); Z = pz + z; s = inn & (Z > zb[b0:b1, a0:a1]); zb[b0:b1, a0:a1][s] = Z[s]; nz = z / R; M = np.stack([X / R, Y / R, nz], -1); N[b0:b1, a0:a1][s] = M[s]; ht[b0:b1, a0:a1][s] = h; ed[b0:b1, a0:a1][s] = nz[s]
    hit = zb > -1e8; g = np.where(hit, zb, 0).astype(np.float32); w = hit.astype(np.float32); occ = np.ones((H, W), np.float32)
    for s in (W * .015, W * .04): occ *= 1 - np.clip((cv2.GaussianBlur(g * w, (0, 0), s) / (cv2.GaussianBlur(w, (0, 0), s) + 1e-3) - g) / (s * 2.6), 0, .5)
    lam = np.clip((N * L).sum(-1) * .5 + .5 + n2 * .6, 0, 1) ** 1.3; cool = (.05 + .36 * lam * occ); hot = np.clip(.34 + ht * .42 + .55 * (1 - occ) + .22 * (1 - ed) - .20 * (lam - .5) + n2 * .30 + n1 * .35, .3, 1); m = sm(.02, .42, ht + (1 - occ) * .55 * (ht > .01) + n1 * .5 * (ht > .01) - .06); return np.clip(cool * (1 - m) + hot * m, 0, 1), cv2.GaussianBlur(w, (0, 0), .7)
def erode(a, W, H, seed, k, size=.09): # torn away in ragged patches: k 0 whole, 1 gone
    if k <= 0: return a
    n = fbm(W, H, W * size, seed, 4); n = np.interp(n, np.quantile(n, np.linspace(0, 1, 33)), np.linspace(0, 1, 33)); e = np.clip(cv2.GaussianBlur(a, (0, 0), W * .07) * 1.6 - .6, 0, 1); q = n * .62 + e * .38; return a * sm(k * 1.08 - .10, k * 1.08 + .03, q)

def boom(N=16, out=288, seed=3, ov=2, rise=.12): # a fireball that rolls outward and turns to smoke
    W = H = out * ov; rr = np.random.default_rng(seed); Q = []
    for sh, (n, d, r) in enumerate([(34, .33, .085), (30, .25, .10), (22, .15, .115)]):
        for i in range(n): a = i / n * 6.283 + rr.normal(0, .16); Q.append((a, d * rr.uniform(.62, 1.24), r * rr.uniform(.5, 1.35), sh, rr.random()))
    y, x = np.mgrid[0:H, 0:W].astype(np.float32); an = np.arctan2(y - H / 2, x - W / 2); rad = np.hypot(x - W / 2, y - H / 2) / W; fr = []
    ray = np.interp(an, np.linspace(-np.pi, np.pi, 65), np.append(q := rr.random(64) ** 3, q[0]))
    for i in range(N):
        t = i / (N - 1); e = 1 - (1 - min(1, t * 1.15 + .10)) ** 3.2; P = []
        for a, d, r, sh, k in Q:
            g = min(1, e * (1.08 - .16 * k)); hh = 1.05 - t * (1.15 + 2.3 * k) - .25 * (2 - sh) * t; P.append((W * (.5 + math.cos(a) * d * g * 1.12), H * (.5 + math.sin(a) * d * g * 1.02 - rise * t * t * (.6 + .4 * sh)), W * .16 * sh * (.4 + .6 * g), W * r * (.36 + .74 * g) * (1 - .30 * max(0, t - .5)), max(0, hh)))
        v, al = billow(P, W, H, seed + 7 + i // 2, .22); al = erode(al, W, H, seed + 5, np.clip((t - .30) / .68, 0, 1) ** .85)
        if t < .42: # a hot flash and streaks thrown out ahead of the smoke
            k = 1 - t / .42; R = .14 + .36 * e; s = sm(R * (.55 + .75 * ray), R * (.55 + .75 * ray) * .55, rad) * k ** .7; v = np.maximum(v * al, s * (.55 + .5 * k)) ; al = np.maximum(al, s); v = v / np.clip(al, .2, 1); c = sm(.22 * (.5 + .5 * e), .04, rad) * k ** 1.5; v = np.clip(np.maximum(v, c * 1.1), 0, 1)
        fr.append(brush1(np.clip(v, 0, 1), al, (out, out), seed + 20 + i, sizes=(10, 5.5, 3, 1.8)))
    return fr
def puff(N=8, out=112, seed=8, ov=3): # one ball of smoke that swells and tears
    W = H = out * ov; rr = np.random.default_rng(seed); Q = [(rr.uniform(0, 6.283), rr.uniform(.05, .22), rr.uniform(.10, .19), rr.random()) for _ in range(20)]; fr = []
    for i in range(N):
        t = i / (N - 1); g = .55 + .45 * (1 - (1 - t) ** 2); P = [(W * (.5 + math.cos(a) * d * g), H * (.52 + math.sin(a) * d * g * .85), W * .2 * k, W * r * g, 0) for a, d, r, k in Q]; v, al = billow(P, W, H, seed + 3, .26); al = erode(al, W, H, seed + 4, np.clip((t - .1) / .9, 0, 1), .16); fr.append(brush1(np.clip(v * 2.1, 0, 1), al, (out, out), seed + i, sizes=(8, 4.5, 2.5)))
    return fr
def blaze(N=12, out=(160, 256), seed=4, ov=2): # fire climbing, a loop
    W, H = out[0] * ov, out[1] * ov; y, x = np.mgrid[0:H, 0:W].astype(np.float32); fr = []; T = W * 2.0; r = np.random.default_rng(seed)
    def tile(size, sd): # noise that repeats upward every T pixels
        g = np.random.default_rng(sd).random((max(2, round(T / size)), int(W / size) + 6)).astype(np.float32); return g, T / len(g), size
    L = [tile(W * .30, seed), tile(W * .15, seed + 1), tile(W * .075, seed + 2), tile(W * .038, seed + 3)]
    def samp(q, X, Y): g, cy, cx = q; gg = np.vstack([g[-2:], g, g[:3]]); return cv2.remap(gg, (X / cx + 2.5).astype(np.float32), (((Y % T) / cy) + 2 - .5 + .5).astype(np.float32), cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)
    for i in range(N):
        s = i / N; up = 1 - y / H; wob = (samp(L[0], x * .6, y * .55 + s * T) - .5) * W * .55 * up + (samp(L[1], x, y * .8 + s * T) - .5) * W * .22 * up; X = x + wob; n = .42 * samp(L[0], X, y * .62 + s * T) + .30 * samp(L[1], X, y * .7 + s * T) + .18 * samp(L[2], X, y * .8 + s * 2 * T) + .10 * samp(L[3], X, y + s * 2 * T); u = np.abs(X / W - .5) / (.38 * (1 - .55 * up ** 1.4)); foot = sm(.0, .16, up) ; body = .98 - up * .92 - u ** 2.2 * .75 - .55 * (1 - foot) * (.35 + u); h = body + (n - .5) * 2.5; a = sm(.06, .20, h); n2 = samp(L[2], X * 1.6, y * .35 + s * 2 * T); v = np.clip(.30 + .50 * sm(.05, 1.25, h) + (n2 - .5) * .75 * sm(.1, .5, h) * (.4 + up), .24, .97); fr.append(brush1(v, a, out, seed + 30, sizes=(9, 5, 2.8, 1.7)))
    return fr
if __name__ == '__main__':
    import time; t = time.time(); show(boom(), 8, '/tmp/boom.png'); print(time.time() - t); show(puff(), 8, '/tmp/puff.png'); show(blaze(), 12, '/tmp/blaze.png'); print(time.time() - t)
