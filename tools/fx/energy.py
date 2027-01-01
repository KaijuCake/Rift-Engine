"""Everything that isn't fire: shockwaves, cuts, lightning, comets, beams, portals, whirlwinds, water, light and rune circles."""
from fluid import *
def grid(W, H): return [a.astype(np.float32) for a in np.mgrid[0:H, 0:W]][::-1]
def uni(n): return np.interp(n, np.quantile(n, np.linspace(0, 1, 33)), np.linspace(0, 1, 33)).astype(np.float32)
def polar(tex, th, r): # sample a texture that wraps round the circle
    h, w = tex.shape; t = np.hstack([tex, tex[:, :4]]); return cv2.remap(t, ((th / (2 * np.pi)) % 1 * w).astype(np.float32), np.clip(r * (h - 1), 0, h - 1.01).astype(np.float32), cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)
def ringtex(nt, nr, seed, oct=4, st=1.): # noise that wraps in angle
    r = np.random.default_rng(seed); o = 0; a = 1.; tot = 0
    for k in range(oct): g = r.random((max(2, int(nr * 2 ** k)) + 1, int(nt * 2 ** k))); g = np.hstack([g[:, -3:], g, g[:, :3]]).astype(np.float32); q = cv2.resize(g, (int(1024 * g.shape[1] / (g.shape[1] - 6)), 256), interpolation=cv2.INTER_CUBIC); c = (q.shape[1] - 1024) // 2; o = o + a * q[:, c:c + 1024]; tot += a; a *= .55
    return uni(o / tot)

def shock(N=9, out=(384, 224), seed=11, ov=2): # a wall of dust and fire running outward along the table
    W, H = out[0] * ov, out[1] * ov; rr = np.random.default_rng(seed); Q = [(i / 118 * 6.283 + rr.normal(0, .05), rr.uniform(.80, 1.10), rr.uniform(.40, 1.25), rr.random()) for i in range(118)]; fr = []
    for i in range(N):
        t = i / (N - 1); e = 1 - (1 - (t * .92 + .08)) ** 2.4; P = [(W * (.5 + math.cos(a) * .43 * d * e), H * (.58 + math.sin(a) * .36 * d * e - .05 * k * e), 30 * math.sin(a) + 40, W * .044 * r * (.45 + .75 * e), max(0, .85 - t * (1.4 + k))) for a, d, r, k in Q]; P.sort(key=lambda p: p[1]); P = [(a, b, j * 1.5, r, h) for j, (a, b, _, r, h) in enumerate(P)]; v, al = billow(P, W, H, seed + 2, .30); al = erode(al, W, H, seed + 6, np.clip((t - .25) / .75, 0, 1), .05); fr.append(brush1(np.clip(v * (1.0 + .4 * (v < .36)), 0, 1), al, out, seed + i, sizes=(8, 4.5, 2.6, 1.7)))
    return fr
def slash(N=6, out=(384, 192), seed=12, ov=2): # one sweep of a loaded brush, left to right
    W, H = out[0] * ov, out[1] * ov; x, y = grid(W, H); fr = []; br = ringtex(3, 34, seed, 3); sp = ringtex(26, 3, seed + 1, 3); R = W * .66; cx, cy = W * .5, H * .20 + R; sp_an = .74
    d = np.hypot(x - cx, y - cy); th = np.arctan2(x - cx, cy - y); u = (th + sp_an) / (2 * sp_an)
    for i in range(N):
        t = i / (N - 1); hd = min(1.04, .42 + t * 3.); tl = max(0, (t - .30) * 1.25); w = H * .30 * np.clip(np.sin(np.clip(u, 0, 1) * np.pi), 0, 1) ** .72 * (1 - .5 * t); k = (d - R) / np.maximum(w, 1); prof = np.where(k > 0, 1 - k * 2.2, 1 + k * .75); n = polar(br, (k * .5 + 1.5) * 1.2, np.clip(u, 0, 1)); m = polar(sp, u * 5.5 + .3, np.clip((k + 1) / 2, 0, 1)); q = prof - (n - .5) * .9 * sm(.1, .9, u * .5 + t * .8) - (m - .5) * .5 * (.3 + t); a = sm(.02, .34, q) * sm(tl - .04, tl + .18, u) * sm(hd + .02, hd - .06, u) * (u > 0) * (u < 1); edge = sm(.30, .0, np.abs(k + .02)) * sm(.0, .3, prof); v = np.clip(.34 + .42 * prof * (.5 + .5 * n) + .60 * edge * (1 - t * .75) + .25 * sm(hd - .3, hd, u) * (1 - t), 0, 1); fr.append(brush1(v * (1 - .32 * t), a * (1 - .25 * t), out, seed + i, sizes=(7, 4, 2.4, 1.6), keep=.45))
    return fr
def bolts(N=6, out=(208, 448), seed=20, ov=2): # lightning, a different strike every time
    from parts import bolt
    from brush import Kit
    W, H = out[0] * ov, out[1] * ov; fr = []
    for i in range(N):
        k = Kit(W, H, seed + i); r = np.random.default_rng(seed + i); m = bolt(k, (W * (.5 + r.uniform(-.12, .12)), -8), (W * .5, H * .97), seed + 40 + i, wd=3.4, s=ov * .8, jit=.105, kids=7); f = cv2.GaussianBlur(m, (0, 0), 1.6 * ov); g = cv2.GaussianBlur(m, (0, 0), 8 * ov); v = np.clip(.36 + m * .7 + f * 1.7, 0, 1); a = np.clip(m * 1.6 + f * 3.0 + g * 3.2, 0, 1); y = np.linspace(0, 1, H)[:, None]; fr.append(brush1(v, a, out, seed + i, sizes=(6, 3, 2, 1.4), keep=.6, lo=.05, hi=.95))
    return fr
def comet(N=8, out=(144, 352), seed=30, ov=2): # falls downward: a burning head with a torn tail
    W, H = out[0] * ov, out[1] * ov; rr = np.random.default_rng(seed); Q = [(rr.random(), rr.uniform(-1, 1), rr.uniform(.6, 1.3), rr.random()) for _ in range(64)]; fr = []
    for i in range(N):
        P = []
        for p, s, r, k in Q: t = (p + i / N) % 1; w = (1 - t) ** .8; P.append((W * (.5 + s * .30 * (.55 + .5 * math.sin(t * 7 + k * 6) * t) * (w * .75 + .25)), H * (.80 - t * .74), W * .2 * (1 - abs(s)) - t * 40, W * .17 * r * (w + .12), 1.25 - t * 1.15 - .3 * k))
        P.append((W * .5, H * .80, W * .1, W * .25, 1.0)); P.append((W * .5, H * .85, W * .12, W * .20, 1.0)); v, al = billow(P, W, H, seed + 3 + i // 2, .16); y = grid(W, H)[1] / H; al = al * sm(.0, .22, y); hd = np.exp(-(((grid(W, H)[0] / W - .5) / .17) ** 2 + ((y - .82) / .06) ** 2)); v = np.clip(v * .94 + hd * .5, 0, 1); fr.append(brush1(v, al, out, seed + i, sizes=(8, 4.5, 2.6, 1.7)))
    return fr
def beam(N=6, out=(512, 144), seed=33, ov=2): # runs left to right, repeats end to end
    W, H = out[0] * ov, out[1] * ov; x, y = grid(W, H); A, B, C = ringtex(5, 7, seed, 4), ringtex(9, 14, seed + 1, 4), ringtex(3, 3, seed + 2, 3); fr = []
    for i in range(N):
        s = i / N; th = x / W * 2 * np.pi; k = (y / H - .5) * 2; wv = (polar(C, th - s * 6.283, .5 + 0 * x) - .5) * .30; k = k + wv; a = polar(A, th - s * 6.283, np.clip(k * .5 + .5, 0, 1)); b = polar(B, th - 2 * s * 6.283, np.clip(k * .5 + .5, 0, 1)); e = 1 - np.abs(k) * 1.25; h = e + (a - .5) * .75 + (b - .5) * .35; v = np.clip(.26 + .62 * sm(.05, 1.0, h) + .5 * np.exp(-(k / .16) ** 2), 0, 1); al = sm(.10, .34, h); fr.append(brush1(v, al, out, seed, sizes=(7, 4, 2.4, 1.6), keep=.35))
    return fr
def swirl(out=(384, 384), seed=36, ov=2, tw=2.1, arms=3): # a portal: arms of light wound into a dark heart
    W, H = out[0] * ov, out[1] * ov; x, y = grid(W, H); X, Y = (x / W - .5) * 2, (y / H - .5) * 2; r = np.hypot(X, Y); th = np.arctan2(Y, X) + tw * np.log(r + .12) * 1.5; n = polar(ringtex(arms * 2, 4, seed, 5), th, np.clip(r, 0, 1)); n2 = polar(ringtex(14, 9, seed + 1, 4), th * 1.0, np.clip(r, 0, 1)); arm = .5 + .5 * np.cos(th * arms); h = arm * .62 + n * .55 + n2 * .25 - .35; band = sm(.10, .34, r) * sm(1.0, .62, r + (n - .5) * .34); v = np.clip(.12 + h * band * 1.0 + .35 * np.exp(-((r - .27) / .07) ** 2) * (.4 + n), 0, 1); a = sm(.98, .72, r + (n - .5) * .40) ; v = v * sm(.02, .30, r) + .05; return [brush1(v, a, out, seed, sizes=(9, 5, 2.8, 1.7))]
def tornado(N=8, out=(224, 304), seed=40, ov=2):
    W, H = out[0] * ov, out[1] * ov; x, y = grid(W, H); up = 1 - y / H; T1, T2 = ringtex(4, 6, seed, 5), ringtex(9, 16, seed + 1, 4); fr = []
    for i in range(N):
        s = i / N * 6.283; cx = W * (.5 + .055 * np.sin(up * 6 + s) * up); R = W * (.075 + .36 * np.clip(up, 0, 1) ** 1.35); u = np.clip((x - cx) / R, -1.4, 1.4); q = np.clip(u, -.999, .999); th = np.arcsin(q); a = polar(T1, th + s + up * 5.5, np.clip(up + .10 * np.cos(th), 0, 1)); b = polar(T2, th + 2 * s + up * 8, np.clip(up + .08 * np.cos(th), 0, 1)); f = a * .62 + b * .38; bk = polar(T1, np.pi - th + s + up * 5.5, np.clip(up - .1, 0, 1)); lam = np.clip(.62 - .5 * u, 0, 1); al = sm(1.0, .74, np.abs(u) + (b - .5) * .7) * sm(.30, .56, np.maximum(f, bk * .9)) * sm(.0, .10, up) * sm(1.02, .84, up + (a - .5) * .3); v = np.clip(.16 + .85 * f * (.35 + .75 * lam) - .06 + .28 * sm(.62, .9, f) * lam, 0, 1); fr.append(brush1(v, al, out, seed, sizes=(8, 4.5, 2.6, 1.7), keep=.3))
    return fr
def rays(out=(448, 448), seed=44, ov=2): # shafts of light, turned slowly by the page
    W, H = out[0] * ov, out[1] * ov; x, y = grid(W, H); X, Y = (x / W - .5) * 2, (y / H - .5) * 2; r = np.hypot(X, Y); th = np.arctan2(Y, X); rr = np.random.default_rng(seed); n = 46; q = rr.random(n); L = rr.uniform(.55, 1.0, n); w = np.interp(th, np.linspace(-np.pi, np.pi, n + 1), np.append(q, q[0])); l = np.interp(th, np.linspace(-np.pi, np.pi, n + 1), np.append(L, L[0])); s = sm(.45, .80, w); a = s * sm(l, .12, r) ** 1.4 * .85 + np.exp(-(r / .17) ** 2) * .95; v = np.clip(.45 + .55 * np.exp(-(r / .33) ** 2) + .15 * s, 0, 1); return [brush1(v, np.clip(a, 0, 1), out, seed, sizes=(8, 4, 2.4), keep=.6, lo=.04, hi=1.)]
def halo(out=(320, 320), seed=47, ov=2): # soft round light, slightly uneven, for lighting the table around an effect
    W, H = out[0] * ov, out[1] * ov; x, y = grid(W, H); r = np.hypot(x / W - .5, y / H - .5) * 2; n = fbm(W, H, W * .2, seed) - .5; a = np.clip(1 - r - n * .12, 0, 1) ** 1.9; return [(cv2.resize(np.clip(.35 + .65 * a, 0, 1), out), cv2.resize(a * .95, out).astype(np.float32))]
def hoop(out=(288, 288), seed=48, ov=2): # one loaded stroke pulled round in a circle
    W, H = out[0] * ov, out[1] * ov; x, y = grid(W, H); X, Y = (x / W - .5) * 2, (y / H - .5) * 2; r = np.hypot(X, Y); th = np.arctan2(Y, X); br = ringtex(4, 26, seed, 3); lo = ringtex(5, 2, seed + 1, 3); w = .045 + .075 * polar(lo, th, .5 + 0 * r); k = (r - .84) / w; n = polar(br, th, np.clip(k * .3 + .5, 0, 1)); q = 1 - np.abs(k) - (n - .5) * 1.1; v = np.clip(.40 + .5 * sm(0, .8, q) + .3 * np.exp(-((k - .45) / .22) ** 2), 0, 1); a = np.clip(sm(.02, .4, q) + .35 * np.exp(-(k / 2.2) ** 2), 0, 1); return [brush1(v, a, out, seed, sizes=(5, 3, 2), keep=.45, lo=.04, hi=.95)]
def dome(N=8, out=(288, 288), seed=50, ov=2): # a globe of cut light that snaps shut, plate by plate
    W, H = out[0] * ov, out[1] * ov; x, y = grid(W, H); X, Y = (x / W - .5) * 2.12, (y / H - .5) * 2.12; r = np.hypot(X, Y); z = np.sqrt(np.clip(1 - r * r, 0, 1)); s = 3.1; f = np.arcsin(np.clip(r, 0, 1)) / np.maximum(r, 1e-3); la = -Y * f; px, py = X * f * s, -Y * f * s; q = np.round(py / .866); ox = np.where(q % 2 == 0, 0, .5); best = np.full(x.shape, 9., np.float32); sec = best.copy(); cid = np.zeros(x.shape)
    for dy in (-1, 0, 1):
        for dx in (-1, 0, 1): j = q + dy; o = np.where(j % 2 == 0, 0, .5); i = np.round(px - o) + dx; d = np.hypot(px - (i + o), py - j * .866); c = (np.sin(i * 127.1 + j * 311.7) * 43758.5) % 1; m = d < best; sec = np.where(m, best, np.minimum(sec, d)); cid = np.where(m, c, cid); best = np.where(m, d, best)
    e = sec - best; edge = sm(.16, .02, e); rim = r ** 7; fr = []; tp = la / 3.14 + .5
    for i in range(N):
        t = i / (N - 1); on = sm(0, .22, t * 1.5 - .75 * tp - .25 * cid); flash = np.exp(-((t * 1.5 - .75 * tp - .25 * cid - .16) / .12) ** 2); al = (r < 1) * np.clip(on * (.12 + .10 * cid + .62 * edge + .75 * rim) + flash * .6, 0, 1); al = np.where(r < 1, al, 0) * (1 - .10 * t); hi = np.exp(-(((X + .38) / .26) ** 2 + ((Y + .52) / .13) ** 2)) * on; v = np.clip(.42 + .35 * edge + .4 * rim + .5 * flash + .5 * hi, 0, 1); fr.append(brush1(v, np.clip(al + hi * .45, 0, 1), out, seed, sizes=(6, 3.4, 2.2, 1.5), keep=.5, lo=.04, hi=.9))
    return fr

# ---------------------------------------------------------------- rune circles
def glyph(im, cx, cy, s, ang, r, w): # an invented letter: a stem, two branches and a dot
    c, q = math.cos(ang), math.sin(ang); T = lambda p: (int((cx + (p[0] * c - p[1] * q) * s) * 16), int((cy + (p[0] * q + p[1] * c) * s) * 16)); P = [(-.35, -.5), (0, -.5), (.35, -.5), (-.35, 0), (0, 0), (.35, 0), (-.35, .5), (0, .5), (.35, .5)]; k = r.integers(0, 3); L = [(1, 7), (0, 6), (2, 8)][k]; cv2.line(im, T(P[L[0]]), T(P[L[1]]), 1., w, cv2.LINE_AA, 4)
    for _ in range(r.integers(2, 4)): a, b = r.choice(9, 2, replace=False); cv2.line(im, T(P[a]), T(P[b]), 1., w, cv2.LINE_AA, 4)
    if r.random() < .5: p = T((r.choice([-.6, .6]), r.choice([-.25, .25]))); cv2.circle(im, p, int(s * .10 * 16), 1., -1, cv2.LINE_AA, 4)
def circle(kind, out=(384, 384), seed=60, ov=2):
    W = out[0] * ov; im = np.zeros((W, W), np.float32); c = W / 2; R = W * .47; r = np.random.default_rng(seed + sum(map(ord, kind))); C = lambda q, w=3, v=1.: cv2.circle(im, (int(c * 16), int(c * 16)), int(q * R * 16), v, w, cv2.LINE_AA, 4); pt = lambda a, q: (int((c + math.cos(a) * q * R) * 16), int((c + math.sin(a) * q * R) * 16)); ln = lambda a, b, w=3, v=1.: cv2.line(im, a, b, v, w, cv2.LINE_AA, 4)
    def arc(q, a0, a1, w=3): cv2.ellipse(im, (int(c * 16), int(c * 16)), (int(q * R * 16),) * 2, 0, math.degrees(a0), math.degrees(a1), 1., w, cv2.LINE_AA, 4)
    def star(n, k, q, w=3, a0=-math.pi / 2):
        for i in range(n): ln(pt(a0 + i * 6.2832 / n, q), pt(a0 + (i + k) * 6.2832 / n, q), w)
    def poly(P, w=3, fill=False): Q = np.array(P, np.int32)[None]; (cv2.fillPoly(im, Q, 1., cv2.LINE_AA, 4) if fill else cv2.polylines(im, Q, True, 1., w, cv2.LINE_AA, 4))
    def petal(a, q0, q1, wd, w=3, fill=False): S = [pt(a, q0)] + [pt(a - wd * math.sin(t * math.pi), q0 + (q1 - q0) * t) for t in np.linspace(.1, .9, 9)] + [pt(a, q1)] + [pt(a + wd * math.sin(t * math.pi), q0 + (q1 - q0) * t) for t in np.linspace(.9, .1, 9)]; poly(S, w, fill)
    if kind.startswith('ring'): # outer bands of writing
        n = {'ring1': 28, 'ring2': 18, 'ring3': 12}[kind]; C(.985, 7); C(.93, 2); C(.76, 5); C(.72, 2)
        for i in range(n):
            a = i * 6.2832 / n
            if i % (n // 6) == 0: petal(a, .74, .97, .05, 3, True)
            else: glyph(im, *(q / 16 for q in pt(a, .845)), R * .125, a + math.pi / 2, r, 5)
        if kind != 'ring1':
            for i in range(n): arc(1.0, i * 6.2832 / n + .06, i * 6.2832 / n + .14, 14)
    elif kind == 'fury': # blades and flame round a forge star
        star(3, 1, .92, 9); star(9, 4, .60, 2); [petal(math.pi / 2 + i * 2.0944, .50, .97, .13, 5, True) for i in range(3)]; C(.46, 5); C(.40, 2); [petal(-math.pi / 2 + i * 1.0472, .10, .40, .24, 4, i % 2 == 0) for i in range(6)]; [petal(-math.pi / 2 + i * 2.0944, .52, .80, .05, 3, True) for i in range(3)]
    elif kind == 'calm': # a lotus on still water
        [petal(i * 6.2832 / 8, .16, .92, .30, 5) for i in range(8)]; [petal(i * 6.2832 / 8 + .3927, .14, .66, .24, 3, i % 2 == 0) for i in range(8)]; C(.13, 6); [arc(q, i * 1.5708 + .3 * j, i * 1.5708 + 1.0 + .3 * j, 3) for j, q in enumerate((.74, .82, .90)) for i in range(4)]
    elif kind == 'mind': # crossing orbits and stars
        for k in range(3): cv2.ellipse(im, (int(c * 16), int(c * 16)), (int(.90 * R * 16), int(.34 * R * 16)), k * 60, 0, 360, 1., 6, cv2.LINE_AA, 4)
        C(.90, 2); C(.18, 6)
        for i in range(6): a = i * 1.0472 + .5236 * 0; p = pt(a, .90); cv2.circle(im, p, int(R * .045 * 16), 1., -1, cv2.LINE_AA, 4)
        for i in range(12): a = i * .5236 + .2618; petal(a, .60, .74, .05, 2, True)
        [petal(i * 1.5708, .0, .30, .5, 3, True) for i in range(4)]
    elif kind == 'body': # knotted roots and a fist-hard square
        star(4, 1, .92, 8); star(4, 1, .92, 8, 0); star(8, 3, .70, 4); C(.36, 7); [petal(i * .7854, .40, .60, .16, 4, True) for i in range(8)]; star(4, 1, .28, 6, 0); star(4, 2, .28, 4)
    elif kind == 'chaos': # a storm of hooks
        for i in range(7):
            a = i * 6.2832 / 7; S = [pt(a + 1.5 * t ** 1.5, .12 + .80 * t) for t in np.linspace(0, 1, 26)]; S2 = [pt(a + 1.5 * t ** 1.5 + .34 * math.sin(t * math.pi) * (1 - t * .4), .12 + .80 * t) for t in np.linspace(1, 0, 26)]; poly(S + S2, 3, i % 2 == 0); poly(S, 5) if False else None
        C(.93, 3); C(.10, 8); [petal(i * 6.2832 / 7 + .2, .80, .99, .06, 2, True) for i in range(7)]
    elif kind == 'order': # a sun over a gate
        C(.44, 8); C(.36, 3); C(.90, 3); [petal(i * 6.2832 / 16, .50, .92 if i % 2 == 0 else .74, .055, 3, True) for i in range(16)]; star(8, 3, .36, 3); C(.12, 8); star(4, 1, .22, 5)
    elif kind == 'void': # an eye that looks back
        petal(0, -.88, .88, .0, 3); S = [(c + math.cos(t) * R * .92, c + math.sin(t) * R * .46 * abs(math.sin(t)) ** .4) for t in np.linspace(0, 6.2832, 90)]; poly([(int(a * 16), int(b * 16)) for a, b in S], 8); C(.40, 6); petal(math.pi / 2, -.40, .40, .0, 3); poly([(int((c + math.sin(t) * R * .10) * 16), int((c - math.cos(t) * R * .38) * 16)) for t in np.linspace(0, 6.2832, 40)], 3, True); [petal(-math.pi / 2 + (i - 3) * .36, .56, .94, .05, 3, True) for i in range(7)]; [petal(math.pi / 2 + (i - 3) * .36, .56, .94, .05, 3, True) for i in range(7)]
    elif kind == 'time': # a clock face
        C(.92, 6); C(.80, 2); C(.28, 4); [ln(pt(i * 6.2832 / 60, .82), pt(i * 6.2832 / 60, .90 if i % 5 else .74), 3 if i % 5 else 8) for i in range(60)]; [glyph(im, *(q / 16 for q in pt(i * .5236 - math.pi / 2, .62)), R * .13, i * .5236, r, 5) for i in range(12)]; star(12, 5, .44, 2); [petal(i * .7854, .02, .26, .3, 2, i % 2 == 0) for i in range(8)]
    elif kind == 'moon': C(.92, 5); C(.60, 6); cv2.circle(im, (int((c + .26 * R) * 16), int((c - .10 * R) * 16)), int(.50 * R * 16), 1., 5, cv2.LINE_AA, 4); [petal(i * .7854, .64, .90, .09, 3, True) for i in range(8)]; [petal(i * .7854 + .39, .0, .22 if i % 2 else .13, .3, 3, True) for i in range(8)]
    n1, n2 = uni(fbm(W, W, W * .12, seed + 9)), uni(fbm(W, W, W * .02, seed + 10, 3)); im = cv2.remap(im, *(np.stack(grid(W, W)) + (np.stack([n2, n1]) - .5) * 3).astype(np.float32), cv2.INTER_LINEAR); s1, s2, s3 = [cv2.GaussianBlur(im, (0, 0), q * ov) for q in (1.2, 5, 16)]
    v = np.clip(.30 + .62 * im * (.30 + .85 * n1) + .5 * s1 * (.6 + .5 * n2) + .12 * s2, 0, 1); a = np.clip(im * (.72 + .5 * n2) * (1 - .22 * n1) + s1 * .5 + s2 * .75 + s3 * .55, 0, 1); return brush1(v, a, out, seed, sizes=(5, 3, 2, 1.4), keep=.55, lo=.05, hi=.95)
CIRC = ['ring1', 'ring2', 'ring3', 'fury', 'calm', 'mind', 'body', 'chaos', 'order', 'void', 'time', 'moon']
if __name__ == '__main__':
    import time; t = time.time()
    J = dict(shock=lambda: (shock(), 5), slash=lambda: (slash(), 7), bolts=lambda: (bolts(), 6), comet=lambda: (comet(), 8), beam=lambda: (beam(), 3), tornado=lambda: (tornado(), 8), dome=lambda: (dome(), 8), circ=lambda: ([circle(k) for k in CIRC], 6), swirl=lambda: (swirl() + rays((384, 384)) + [tuple(cv2.resize(q, (384, 384)) for q in halo()[0])], 3))
    for k in (sys.argv[1:] or J): f, c = J[k](); show(f, c, f'/tmp/e_{k}.png'); print(k, round(time.time() - t, 1), flush=True)
