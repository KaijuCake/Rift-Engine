"""Weapons, stones, roots, crystals, water and void limbs: sculpted, lit and repainted like the dragons."""
from energy import *
from brush import Kit
def shot(m, W, H, cam=None, scale=60., at=(0, 0, 0), key=(-.6, -.7, .8), out=(128, 128), seed=5, gain=1.15, tilt=.0, sizes=(9, 5, 2.8, 1.7), rim=.55, gam=1.25, spill=.4):
    at = np.array(at, float); c = cam or Cam(at + V(0, -30 * math.cos(tilt), 30 * math.sin(tilt)), at, (0, 0, 1), W, H, 0, scale); g = render(m, c, key, size=1000); p = planes(g, key, (.9, .3, .2), (.1, -.3, -.9), seed, veins=False, spill=spill); v = np.clip(p['V'] * gain, 0, 1) ** gam; G = p['G']; v = np.clip(np.maximum(v, .52 * sm(.0, .55, G) + .48 * G) * p['A'] + (1 - p['A']) * (.45 + .4 * G) + rim * G * .3, 0, 1); a = np.clip(p['A'] + G * .85, 0, 1); return brush1(v, a, out, seed, sizes=sizes, keep=.28, lo=.08, hi=.86)
def bladeset(m, P, w, th, mat=BODY, em=0.): # a blade with a ridge: P along its length, w half-widths, th thickness
    n = len(P); T, U, S = frames(P, (0, -1, 0)); prof = np.array([[-1, 0], [-.62, .75], [-.22, 1], [.22, 1], [.62, .75], [1, 0], [.4, -1], [-.4, -1], [-1, 0]]); Q = P[:, None] + S[:, None] * (prof[:, 0][None] * w[:, None])[..., None] + U[:, None] * (prof[:, 1][None] * th)[..., None]
    for i in range(8): m.grid(Q[:, i:i + 2], mat, em=em, flip=True) # flat facets
def sword(out=(144, 400)): # point down
    m = Mesh(); z = np.linspace(1.2, -5.6, 60); t = np.linspace(0, 1, 60); w = interp([0, .06, .14, .5, .74, 1], [.50, .66, .46, .58, .60, .01], t); bladeset(m, np.stack([0 * z, 0 * z, z], 1), w, .16); t2 = np.linspace(0, 1, 40); C = np.stack([0 * t2, 0 * t2 - .17, .6 - 4.6 * t2], 1); m.tube(C, .09 * (1 - t2 ** 3) + .01, GLOW, 8, ry=.05, em=1.)
    for sd in (-1, 1): G = spline([[0, 0, 1.3], [sd * .8, 0, 1.25], [sd * 1.35, 0, 1.0], [sd * 1.72, 0, 1.5]], 40); m.tube(G, np.linspace(.26, .03, 40), BODY, 14, ry=np.linspace(.22, .03, 40)); m.cone((sd * .55, 0, 1.15), (sd * .8, 0, .45), .13, BODY)
    m.tube(np.array([[0, 0, 1.3 + .1 * i] for i in range(19)]), .15 + .025 * np.sin(np.arange(19) * 2.2), BODY, 14); m.ball((0, 0, 3.3), .30, BODY); m.ball((0, -.24, 1.32), (.2, .12, .26), GLOW, em=1.); m.ball((0, -.2, 3.3), .13, GLOW, em=1.)
    return shot(m, out[0] * 2, out[1] * 2, scale=84, at=(0, 0, -1.05), out=out, key=(-.8, -.9, .3))
def axe(out=(224, 336)): # a headsman's axe, edge to the left and down
    m = Mesh(); m.tube(np.array([[.4, 0, z] for z in np.linspace(-3.6, 3.2, 60)]), .15, BODY, 14, disp=lambda u, th: .03 * np.sin(u * 90)); m.cone((.4, 0, 3.1), (.4, 0, 3.9), .2, BODY); m.ball((.4, 0, -3.7), .26, BODY)
    t = np.linspace(0, 1, 40); A = spline([[.35, 0, 2.5], [-1.0, 0, 3.0], [-2.3, 0, 3.6]], 40); B = spline([[.35, 0, 1.0], [-.9, 0, .4], [-1.7, 0, -1.3]], 40); g = np.linspace(0, 1, 26); E = 1 + .0 * g
    for s in (-1, 1):
        P = A[:, None] * (1 - g[None, :, None]) + B[:, None] * g[None, :, None]; bow = np.sin(np.pi * g)[None] * t[:, None] ** 3 * .75; P = P.copy(); P[..., 0] -= bow; P[..., 1] = s * (.20 * (1 - t[:, None]) ** .7 + .06 * (t[:, None] < .72)); m.grid(P, BODY, flip=s > 0)
    m.grid(np.stack([np.stack([A[:, 0] * .5 + B[:, 0] * .5 + .25, 0 * t - .23, A[:, 2] * .55 + B[:, 2] * .45 + .10], 1), np.stack([A[:, 0] * .5 + B[:, 0] * .5 + .25, 0 * t - .23, A[:, 2] * .45 + B[:, 2] * .55 - .10], 1)], 1)[4:26], GLOW, em=1.); m.cone((.5, 0, 1.8), (1.6, 0, 1.75), .28, BODY)
    return shot(m, out[0] * 2, out[1] * 2, scale=78, at=(-.55, 0, .1), out=out, key=(-.8, -.8, .6))
def hammer(out=(224, 256)):
    m = Mesh(); m.tube(np.array([[0, 0, z] for z in np.linspace(-3.2, 1.6, 50)]), .16, BODY, 14, disp=lambda u, th: .03 * np.sin(u * 80)); sq = lambda u, th, x, y: (np.sign(x) * np.abs(x / 1.) ** .55 * .9, np.sign(y) * np.abs(y) ** .55 * .9); t = np.linspace(-1.9, 1.9, 50); m.tube(np.stack([t, 0 * t, 0 * t + 1.7], 1), interp([-1.9, -1.8, -1.3, -1.1, 1.1, 1.3, 1.8, 1.9], [.02, .95, 1., .74, .74, 1., .95, .02], t), BODY, 48, shape=sq)
    m.ball((0, -.74, 1.7), (.42, .16, .42), GLOW, em=1.)
    for x in (-1.2, 1.2): m.tube(np.stack([0 * t[:20] + x, np.cos(np.linspace(0, 6.283, 20)) * 1.02, 1.7 + np.sin(np.linspace(0, 6.283, 20)) * 1.02], 1), .07, HORN, 8)
    return shot(m, out[0] * 2, out[1] * 2, scale=84, at=(0, 0, -.15), out=out, tilt=.2)
def eye(N=7, out=(288, 208)):
    fr = []
    for i in range(N):
        t = sst(0, .75, i / (N - 1)); m = Mesh(); m.ball((0, 0, 0), 1.55, FLESH, em=.25); op = lerp(.03, .80, t); a = np.linspace(-1.15, 1.15, 60)[:, None]
        m.ball((0, -.66, 0), (.92, .92, .92), FLESH, em=.18); [m.cone(V(math.cos(q) * .20, -1.60, math.sin(q) * .20), V(math.cos(q) * .80, -1.42, math.sin(q) * .80), .075, GLOW, em=.9, n=6, seg=5) for q in np.linspace(0, 6.283, 27)[:-1]]; m.ball((0, -1.40, 0), (.16 + .10 * (1 - t), .34, .62), BODY, em=-1.2, ); m.a[-1][:, 4] = .0
        for sg in (1, -1):
            g = np.linspace(0, 1, 30)[None]; el = sg * (op * np.clip(np.cos(a / 1.15 * 1.5708), 0, 1) ** .8 + g * (1.55 - op * .7)); R = 1.68 + .12 * np.sin(np.pi * g) + .22 * np.exp(-(g / .10) ** 2); P = np.stack([R * np.sin(a) * np.cos(el * .82), -R * np.cos(a) * np.cos(el * .82), R * np.sin(el * .82)], -1); m.grid(P, BODY, flip=sg < 0)
            for k in range(9): j = 6 + k * 6; b = P[j, 1]; d = nrm(b); m.cone(b, b + (d * .35 + V(d[0] * .5, 0, sg * 1.)) * (.75 + .25 * math.cos(a[j, 0])) * (.4 + .6 * t), .11, HORN, bend=V(d[0] * .1, -.12, 0), n=10, seg=7)
        fr.append(shot(m, out[0] * 2, out[1] * 2, scale=98, out=out, seed=6, key=(-.3, -.8, .9)))
    return fr
def banner(N=6, out=(192, 304)):
    fr = []
    for i in range(N):
        m = Mesh(); ph = i / N * 6.283; m.tube(np.array([[-1.5, 0, z] for z in np.linspace(-4.2, 3.6, 40)]), .11, BODY, 12); m.cone((-1.5, 0, 3.5), (-1.5, 0, 4.7), .26, BODY, flat=.4); m.tube(np.array([[x, 0, 3.0] for x in np.linspace(-1.7, 1.5, 20)]), .08, HORN, 10); x, z = np.meshgrid(np.linspace(0, 1, 50), np.linspace(0, 1, 70), indexing='ij'); L = 4.6 - 1.0 * np.abs(x - .5) * 2 * 0 + .8 * np.abs(x - .5) * 2; y = .34 * z ** .7 * np.sin(z * 5.5 - ph + x * 2.2) + .15 * np.sin(x * 7 + ph) * z; P = np.stack([-1.4 + 2.8 * x + .16 * np.sin(z * 4 - ph) * z, y, 3.0 - z * L], -1); m.grid(P, SKIN, z * .4, x, two=1.)
        q = np.linspace(0, 6.283, 40); I = lambda u, w: (int(u * 49), int(w * 69)); C = np.array([P[I(.5 + .27 * math.cos(k), .40 + .165 * math.sin(k))] for k in q]) + V(0, -.06, 0); m.tube(C, .075, GLOW, 8, em=1.)
        for k in range(8): a = k * .7854; A, B = P[I(.5 + .10 * math.cos(a), .40 + .06 * math.sin(a))], P[I(.5 + (.42 if k % 2 == 0 else .33) * math.cos(a), .40 + (.26 if k % 2 == 0 else .20) * math.sin(a))]; m.cone(A + V(0, -.08, 0), B + V(0, -.08, 0), .10, GLOW, em=1., n=8, seg=6)
        fr.append(shot(m, out[0] * 2, out[1] * 2, scale=66, at=(-.1, 0, .2), out=out, seed=7, key=(-.7, -.9, .5)))
    return fr
def chain(N=4, out=(320, 160)): # heavy links in a tilted ring; the loop turns it one link on
    fr = []; n = 18
    for i in range(N):
        m = Mesh()
        for k in range(n):
            a = (k + 2 * i / N) / n * 6.283; c = V(math.cos(a), math.sin(a), 0) * 3.4; T = V(-math.sin(a), math.cos(a), 0); X = V(0, 0, 1) if k % 2 else V(math.cos(a), math.sin(a), 0); q = np.linspace(0, 6.283, 28); L = c + T * (np.cos(q) * .80)[:, None] + X * (np.sin(q) * .42)[:, None]; m.tube(L, .15, BODY, 10, up0=nrm(np.cross(T, X)))
            if k % 2 == 0: m.ball(c, (.12, .12, .12), GLOW, em=1.)
        fr.append(shot(m, out[0] * 2, out[1] * 2, scale=74, out=out, seed=8, tilt=.42, key=(-.5, -.6, 1)))
    return fr
def shardburst(N=8, out=(320, 272), seed=70): # crystals punched up out of the ground
    rr = np.random.default_rng(seed); Q = [(a := rr.uniform(0, 6.283), rr.uniform(.1, 1.0) ** .7, rr.uniform(.6, 1.25), rr.random()) for _ in range(34)]; fr = []
    for i in range(N):
        t = i / (N - 1); m = Mesh()
        for a, d, L, k in sorted(Q, key=lambda q: -math.sin(q[0])):
            g = sst(0, 1, t * 3.4 - d * .7 - k * .25); g = g * (1 + .10 * math.sin(min(1, max(0, t * 3 - d)) * 3.14)); s = 1 - .0 * t; 
            if g < .02: continue
            b = V(math.cos(a) * d * 1.7, math.sin(a) * d * 1.2, -.2); dr = nrm(V(math.cos(a) * d * .95, math.sin(a) * d * .5, 1.05)); h = 3.3 * L * (1.15 - .55 * d) * g; r = .30 * L * (1.1 - .3 * d); P = b + dr * np.linspace(0, 1, 5)[:, None] * h; u = np.array([0, .3, .62, .80, 1]); P = b + dr * (u * h)[:, None]; m.tube(P, np.array([.7, .9, 1., .82, .01]) * r, BODY, 6, up0=(rr.random() - .5, 1, 0), em=np.array([.5, .25, .0, 0, .3])[:, None] * (1 - t * .6)) ; q = m.a[-1]; q[:, 0] = BODY
        if not m.v: m.ball((0, 0, -.5), .3, GLOW, em=1.)
        v, a = shot(m, out[0] * 2, out[1] * 2, scale=96, at=(0, 0, 1.25), out=out, seed=9, tilt=.35, key=(-.7, -.6, .8), gain=1.35); k = np.clip((t - .62) / .42, 0, 1); a2 = erode(a, *out, seed + 3, k, .05) if k > 0 else a; fr.append((v, a2))
    return fr
def vines(N=9, out=(352, 256), seed=74): # thorned roots bursting up, arching over and digging back in
    rr = np.random.default_rng(seed); Q = [(j / 13 * 6.283 * 5 + rr.normal(0, .12), rr.uniform(.75, 1.25), rr.choice([-1, 1]) * rr.uniform(.4, 1.1), rr.random()) for j in range(13)]; fr = []
    for i in range(N):
        t = i / (N - 1); m = Mesh(); g = sst(0, .56, t)
        for a, L, cu, k in sorted(Q, key=lambda q: -math.sin(q[0])):
            gg = min(1, g * 1.3 - k * .22)
            if gg < .06: continue
            s = np.linspace(0, 1, 60); o = V(math.cos(a), math.sin(a) * .8, 0); w = np.cross(o, V(0, 0, 1)); arch = np.sin(s ** .8 * 3.0) * (1 - .25 * s); P = o * (1.25 + 1.95 * L * s ** 1.2)[:, None] + V(0, 0, 1) * (3.1 * L * arch - .25)[:, None] + w * (np.sin(s * 4.2) * .55 * cu)[:, None]; n = max(8, int(60 * gg)); P = P[:n]; r = .46 * L * (1 - np.linspace(0, 1, n)) ** .7 * (.45 + .55 * gg) + .02; m.tube(P, r, BODY, 20, disp=lambda u, th: .07 * L * np.sin(th * 3 + u * 11) + .02 * np.sin(th * 7 + u * 40)); T = nrm(np.gradient(P, axis=0))
            for j in range(7, n - 3, 5): q = rr.uniform(0, 6.283); u = nrm(np.cross(T[j], w)); d = nrm(u * math.cos(q) + np.cross(T[j], u) * math.sin(q)); m.cone(P[j] + d * r[j] * .7, P[j] + d * (r[j] + .34 * L) + T[j] * .2, .11 * L, HORN, n=7, seg=7)
            for j in range(20, n - 4, 13): sd = 1 if (j // 13) % 2 else -1; b = P[j]; d = nrm(w * sd * .8 + V(0, 0, .5) + T[j] * .7); z = np.linspace(0, 1, 9)[:, None]; e = np.linspace(-1, 1, 7)[None]; q = nrm(np.cross(d, V(0, -1, .5))); sz = .95 * L * (.5 + .5 * gg); m.grid(b + d * (z * sz)[..., None] + q * (e * np.sin(np.pi * np.clip(z, .02, 1) ** .8) * .32 * sz)[..., None] + V(0, 0, -.25) * (z ** 2 * sz)[..., None], SKIN, z * np.ones_like(e), .5 + .5 * e * np.ones_like(z), two=1.)
        v, al = shot(m, out[0] * 2, out[1] * 2, scale=78, at=(0, 0, 1.0), out=out, seed=10, tilt=.40, key=(-.6, -.5, .9), gain=1.45); k = np.clip((t - .72) / .32, 0, 1); fr.append((v, erode(al, *out, seed + 3, k, .05) if k > 0 else al))
    return fr
def limbs(N=10, out=(352, 304), seed=78): # void limbs rising round a rift, lashing, sinking back
    rr = np.random.default_rng(seed); Q = [(j / 11 * 6.283 + rr.normal(0, .12), rr.uniform(.75, 1.2), rr.uniform(0, 6.283), rr.random()) for j in range(11)]; fr = []
    for i in range(N):
        t = i / (N - 1); m = Mesh(); up = sst(0, .34, t) * (1 - sst(.74, 1.02, t))
        for a, L, ph, k in sorted(Q, key=lambda q: -math.sin(q[0])):
            s = np.linspace(0, 1, 60); o = V(math.cos(a), math.sin(a) * .8, 0); w = nrm(np.cross(o, V(0, 0, 1))); lash = np.sin(s * 5.2 - t * 9 + ph) * .55 * s; hh = 4.4 * L * up; P = o * (1.75 + .75 * np.sin(s * 2.2) - 1.5 * s ** 2.4 * (.4 + .9 * k))[:, None] + V(0, 0, 1) * (-.6 + hh * (s - .30 * s ** 3))[:, None] + w * lash[:, None]; 
            if hh < .3: continue
            m.tube(P, .36 * L * (1 - s) ** .75 + .02, BODY, 18, disp=lambda u, th: .035 * np.abs(np.sin(u * 60)), em=(s > .93)[:, None] * 1.); T, U, S = frames(P)
            for j in range(6, 54, 5): r = .36 * L * (1 - s[j]) ** .75; b = P[j] - o * r * .8; m.ball(b, r * .34, GLOW, em=.9, n=8)
            for j in range(8, 54, 6): r = .36 * L * (1 - s[j]) ** .75; m.cone(P[j] + o * r * .8, P[j] + o * r * .8 + (o * .8 + V(0, 0, .5)) * r * 1.5, r * .32, HORN, n=7, seg=6)
        if not m.v: m.ball((0, 0, -3), .2, BODY)
        fr.append(shot(m, out[0] * 2, out[1] * 2, scale=84, at=(0, 0, 1.45), out=out, seed=11, tilt=.42, key=(-.6, -.5, .9), gain=1.15))
    return fr
def splash(N=9, out=(336, 256), seed=82): # a crown of water thrown up and falling back
    rr = np.random.default_rng(seed); n = 160; an = np.linspace(0, 6.283, n); spk = sum(np.sin(an * f + p) * w for f, p, w in ((9, .3, .5), (14, 1.1, .35), (5, 2., .3), (23, .7, .2))); D = [(rr.uniform(0, 6.283), rr.uniform(.7, 1.3), rr.uniform(.8, 1.35), rr.uniform(.05, .15)) for _ in range(44)]; fr = []
    for i in range(N):
        t = (i + .6) / (N - .4); m = Mesh(); R = 1.0 + 1.5 * (1 - (1 - t) ** 2); h = 2.9 * math.sin(min(1, t * 1.12) * math.pi) ** .8; s = np.linspace(0, 1, 26)[:, None]; top = np.clip(.72 + .34 * spk, .15, 1.5)[None]; hh = h * top; rad = R * (.86 + .34 * s ** 1.6) + .05 * np.sin(an * 11 + 2)[None] * s; P = np.stack([np.cos(an)[None] * rad, np.sin(an)[None] * rad * .85, hh * s ** .85 - .1 + .14 * s * np.sin(an * 7)[None]], -1); m.grid(P, SKIN, s * np.ones((1, n)), None, wrap=True, two=1., em=0)
        w = np.linspace(.15, 1, 12)[:, None]; r2 = (R * 1.0 + .75 * t) * w; z = .10 * np.sin(w * 16 - t * 9) * (1 - t * .5); m.grid(np.stack([np.cos(an)[None] * r2, np.sin(an)[None] * r2 * .85, z * np.ones((1, n)) - .12], -1), BODY, wrap=True, flip=True)
        for a, d, v, r in D: q = R * (1.0 + .62 * d * t * 1.2); zz = v * 5.2 * t * (1.02 - t) * 1.35 + .1; m.ball((math.cos(a) * q, math.sin(a) * q * .85, zz), r * (1 - .4 * t), HORN, n=8)
        v, al = shot(m, out[0] * 2, out[1] * 2, scale=84, at=(0, 0, .85), out=out, seed=12, tilt=.5, key=(-.7, -.4, .9), gain=1.5); v = np.clip(v + .10, 0, 1); k = np.clip((t - .70) / .34, 0, 1); al = al * (1 - .25 * t); fr.append((v, erode(al, *out, seed + 3, k, .05) if k > 0 else al))
    return fr
def rocks(N=8, out=(112, 128), seed=90): # boulders and standing stones: the last ones are tall
    rr = np.random.default_rng(seed); fr = []
    for i in range(N):
        m = Mesh(); tall = i >= 4; th = np.linspace(0, np.pi, 26); ph = np.linspace(0, 6.283, 40); d = np.stack([np.sin(th)[:, None] * np.cos(ph)[None], np.sin(th)[:, None] * np.sin(ph)[None], np.cos(th)[:, None] * np.ones(40)[None]], -1); pl = nrm(rr.normal(size=(15, 3))); of = rr.uniform(.62, 1., 15); r = np.min(np.where((q := d @ pl.T) > .05, of / np.maximum(q, .05), 9.), -1); r = np.minimum(r, 1.35); P = d * r[..., None]
        if tall: P = P * np.array([.62, .62, 1.75]); P[..., 0] += .12 * P[..., 2] * rr.choice([-1, 1]); P[..., :2] *= (1 - .32 * np.clip(P[..., 2:], -1, 1.6))
        a, b, c = P[:-1, :-1], P[:-1, 1:], P[1:, :-1]; e = P[1:, 1:]; k = m.k # flat faces
        for q in ((a, b, c), (b, e, c)): N0 = nrm(np.cross(q[1] - q[0], q[2] - q[0])); N0 = N0 * np.sign((N0 * q[0]).sum(-1, keepdims=True) + 1e-9); v = np.stack(q, 2).reshape(-1, 3); nn = np.repeat(N0.reshape(-1, 3), 3, 0); m.v.append(v); m.n.append(nn); A = np.zeros((len(v), 6)); A[:, 4] = 1; m.a.append(A); m.f.append(np.arange(len(v)).reshape(-1, 3) + m.k); m.k += len(v)
        fr.append(shot(m, out[0] * 2, out[1] * 2, scale=74 if not tall else 66, out=out, seed=13 + i, key=(-.8, -.5, .8), gain=1.25, tilt=.3))
    return fr
def bits(out=(72, 72), seed=95): # the small things that fly: embers, petals, leaves, feathers, chips, stars
    W = H = out[0] * 4; x, y = grid(W, H); X, Y = (x / W - .5) * 2, (y / H - .5) * 2; r = np.hypot(X, Y); th = np.arctan2(Y, X); fr = {}; rr = np.random.default_rng(seed); n1, n2 = fbm(W, H, W * .3, seed) - .5, fbm(W, H, W * .1, seed + 1) - .5; B = lambda v, a, k, **q: fr.__setitem__(k, brush1(np.clip(v, 0, 1), np.clip(a, 0, 1), out, seed + len(fr), sizes=(4.5, 2.6, 1.6), **q))
    B(.5 + .6 * np.exp(-(r / .30) ** 2), np.exp(-((r + n1 * .35) / .44) ** 2) * 1.15, 'ember', lo=.05, hi=.95)
    B(.55 + .5 * np.exp(-((X + .5) / .5) ** 2) , sm(1., .2, np.abs(Y) / (.05 + .24 * np.clip((X + .92) / 1.8, 0, 1) ** .8 * sm(.98, .72, X))) * sm(-.98, -.7, X), 'spark')
    st = np.minimum(1, .055 / (np.abs(X * Y) * 3 + .03)) * sm(.98, .25, r) + np.exp(-(r / .16) ** 2); B(.5 + .55 * np.clip(st, 0, 1), st, 'star', lo=.06, hi=.9)
    d = 1.02 - np.abs(X) ** 2.2 * 1.05 - np.abs(Y) * 1.9 / (.75 - .22 * X); B(.35 + .55 * (Y < .02) * (.7 + n2) + .3 * np.exp(-(Y / .05) ** 2), sm(.16, .24, d + n2 * .1), 'leaf')
    q = np.abs(Y + .10 * np.sin(X * 3)) / (.42 * np.sin(np.clip((X + .95) / 1.9, 0, 1) ** .7 * np.pi) + .02); B(.45 + .5 * (1 - q) + n2 * .6 - .2 * X, sm(1.02, .86, q) * (np.abs(X) < .94), 'petal')
    c = np.abs(Y + .16 * X * X - .05) ; w = .30 * np.sin(np.clip((X + .72) / 1.66, 0, 1) ** .6 * np.pi) + .001; bar = .5 + .5 * np.sin((X * 1.1 + c * 1.5) * 34); B(.40 + .35 * bar + .55 * np.exp(-(c / .035) ** 2) - .2 * X, np.maximum(sm(1.05, .8, c / w) * (.65 + .35 * bar), sm(.06, .03, c) * (np.abs(X) < .92)), 'feather')
    P = [(-.7, .25), (-.1, -.78), (.78, -.12), (.18, .72)]; Kx = [(W * (.5 + a / 2), H * (.5 + b / 2)) for a, b in P]; a = np.zeros((H, W), np.uint8); cv2.fillPoly(a, [np.array(Kx, np.int32)], 255, cv2.LINE_AA); a = a / 255.; B(np.where(Y < X * .55 + .05, .78, .34) + n2 * .5 + .4 * np.exp(-((Y - X * .55 - .05) / .05) ** 2), a, 'chip')
    P = [(-.92, .0), (-.1, -.30), (.95, .02), (-.05, .26)]; a = np.zeros((H, W), np.uint8); cv2.fillPoly(a, [np.array([(W * (.5 + q / 2), H * (.5 + b / 2)) for q, b in P], np.int32)], 255, cv2.LINE_AA); a = a / 255.; B(np.where(Y < 0, .88, .42) + n2 * .4 + .25 * X, a, 'needle')
    hx, hy = X * 1.18, -Y * 1.18 + .16; h = (hx ** 2 + hy ** 2 - .55) ** 3 - hx ** 2 * hy ** 3 * 1.35; B(.45 + .45 * np.exp(-(((X + .32) / .26) ** 2 + ((Y + .32) / .22) ** 2)) + n2 * .35 - .15 * Y, sm(.012, -.012, h), 'heart')
    f = np.maximum(np.abs(X) / .60, np.abs(Y) / .86); e = np.maximum(np.abs(X) / .46, np.abs(Y) / .72); g = np.exp(-((np.hypot(X * 1.3, Y) - .30) / .07) ** 2) + np.exp(-(np.hypot(X, Y) / .10) ** 2); B(np.where(e > 1, .82, .26) + g * .7 + n2 * .3 - .15 * Y, sm(1.02, .97, f), 'card')
    s = np.abs(X) / .62 + np.abs(Y) / .90; g = np.exp(-(np.abs(np.abs(X) / .40 + np.abs(Y) / .58 - .72) / .10) ** 2) + np.exp(-(np.abs(X) / .05) ** 2) * (np.abs(Y) < .3); B(.30 + .28 * (X + Y * .6 < 0) + n2 * .5 + g * .75, sm(1.02, .97, s), 'rune')
    u = np.abs(np.abs(X) * .95 + (Y + .15)) ; up = np.abs(Y + .30 - np.abs(X) * .8) < .22; up2 = np.abs(Y - .22 - np.abs(X) * .8) < .16; a = ((up | up2) & (np.abs(X) < .74)).astype(np.float32); B(.60 + .4 * (Y < np.abs(X) * .8 - .3) + n2 * .4, cv2.GaussianBlur(a, (0, 0), 1.5), 'chevron')
    a = (np.exp(-((r - .60) / .085) ** 2) * (np.abs(((th + 2.2) % 6.283) - 3.1) < 2.55)); hd = sm(.0, -.04, np.maximum(-(X * .8 + Y * .2 - .28), np.maximum(X - .98, np.abs(Y + .18 + (X - .6) * -.0) - (.98 - X) * .55))); B(.62 + .3 * n1 + .3 * a, np.clip(a * 1.4 + hd, 0, 1), 'turn')
    return fr
def cracks(out=(352, 352), seed=101): # ground split open, light underneath
    W, H = out[0] * 2, out[1] * 2; k = Kit(W, H, seed); n, cr, val = k.facets(W * .085, seed, wob=.5); n2, c2, v2 = k.facets(W * .04, seed + 1, wob=.5); r = np.hypot(k.x / W - .5, k.y / H - .5) * 2; q = r + (fbm(W, H, W * .16, seed) - .5) * .9; w = sm(1.0, .1, q); e = np.exp(-(cr / (.05 + .30 * w)) ** 2) * w + .5 * np.exp(-(c2 / .16) ** 2) * sm(.6, .1, q); sc = sm(.95, .25, q); v = np.clip(.05 + .10 * val + .95 * e ** .8, 0, 1); a = np.clip(e * 1.25 + sc * .62 * (.6 + .5 * val), 0, 1); return [brush1(v, a, out, seed, sizes=(7, 4, 2.4, 1.6), keep=.35, lo=.04, hi=.95)]
def storm(out=(1000, 640), seed=105): # clouds that close in from the edges of the table
    W, H = out; rr = np.random.default_rng(seed); P = []
    for i in range(330): a = rr.uniform(0, 6.283); d = 1.18 - .52 * rr.random() ** 1.7; x, y = W * (.5 + .56 * d * math.cos(a) * 1.02), H * (.5 + .60 * d * math.sin(a)); P.append((x, y, (d - .6) * 260, W * rr.uniform(.030, .085) * (.45 + .75 * max(0, d - .55) * 1.6), 0))
    v, a = billow(P, W, H, seed, .34); x, y = grid(W, H); r = np.hypot((x / W - .5) * 1.72, (y / H - .5) * 1.72); n = fbm(W, H, 120, seed + 3) - .5; a = a * sm(.52, .95, r + n * .34); inn = np.exp(-((r - .74 + n * .3) / .20) ** 2); v = np.clip(v * 1.5 * (.55 + .85 * inn), 0, .62); A = cv2.GaussianBlur(a, (0, 0), 3); return [brush1(v, A, out, seed, sizes=(20, 10, 5, 2.6), over=1.2, lo=.03, hi=1.)]
if __name__ == '__main__':
    import time
    t = time.time(); J = dict(weap=lambda: ([tuple(cv2.copyMakeBorder(p, (400 - p.shape[0]) // 2, 400 - p.shape[0] - (400 - p.shape[0]) // 2, (224 - p.shape[1]) // 2, 224 - p.shape[1] - (224 - p.shape[1]) // 2, cv2.BORDER_CONSTANT, value=0) for p in q) for q in (sword(), axe(), hammer())], 3), eye=lambda: (eye(), 7), banner=lambda: (banner(), 6), chain=lambda: (chain(), 4), shard=lambda: (shardburst(), 8), vines=lambda: (vines(), 9), limbs=lambda: (limbs(), 5), splash=lambda: (splash(), 9), rocks=lambda: (rocks(), 8), bits=lambda: (list(bits().values()), 7), cracks=lambda: (cracks(), 1), storm=lambda: (storm(), 1))
    for k in (sys.argv[1:] or J): f, c = J[k](); show(f, c, f'/tmp/s_{k}.png'); print(k, round(time.time() - t, 1), flush=True)
