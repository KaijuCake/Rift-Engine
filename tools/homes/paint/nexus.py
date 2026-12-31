"""The home page: a split crystal hanging over an old stone terrace, above a river valley, painted at four times of day.
scene('wide-dawn'), 'tall-night' and so on. The place is the same in all of them; only the sky, the light and what is lit change."""
from parts import *
LAY = dict(
    wide=dict(w=2240, h=1400, s=1.0, c=(1090, 306), R=190, hor=470, ter=560, seed=2),
    tall=dict(w=1000, h=1800, s=.92, c=(540, 410), R=196, hor=610, ter=700, seed=4))
# sky: top to horizon. sun: place in the picture (as a share of width and height), its color and strength. land: shadow, middle, light of rock. wood: leaf colors, dark to light
TIME = dict(
    dawn=dict(sky=['#1d2a5c', '#4a559a', '#a87fae', '#f0a99a', '#ffdca8'], sun=(.262, .250), sc='#ffc890', ss=.50, halo=.62, disc=44, cl=['#39407c', '#7d6a9e', '#d391a0', '#ffc79c', '#fff2d2'], hz='#e9a9a4', far=('#38407a', '#6c6296', '#f0a890'), rock=('#1a1f44', '#474a78', '#e8a88e'), wood=['#101d38', '#1d3a4c', '#3b6258', '#8d9a68', '#f0c68c'], amb='#8a7fc0', gem=.72, lamp=.75, star=.22, mist=.95, river=['#4a5a9a', '#c08aa8', '#ffd6a8']),
    day=dict(sky=['#1b5cae', '#3a86d2', '#72b4e8', '#b2dcf4', '#e6f6fb'], sun=(.80, .075), sc='#fff4d6', ss=.52, halo=.55, disc=40, cl=['#6f93c4', '#9fbfe0', '#d3e6f4', '#f8fcff', '#ffffff'], hz='#a9d2ee', far=('#42689a', '#6f94b8', '#e6eee6'), rock=('#22314e', '#5c6f88', '#f2e8d0'), wood=['#0c2a30', '#1c5040', '#3a7d44', '#86b454', '#e4ec94'], amb='#7ab0e8', gem=.60, lamp=0., star=0., mist=.45, river=['#2a72b8', '#74bce8', '#f0fbff']),
    dusk=dict(sky=['#1a1748', '#4a2a74', '#a8407c', '#f0704c', '#ffc468'], sun=(.655, .285), sc='#ff9c4c', ss=.55, halo=.85, disc=58, cl=['#2c2058', '#6a3478', '#c44c70', '#ff8e54', '#ffe0a0'], hz='#e0705c', far=('#2c1f58', '#55326a', '#f07a50'), rock=('#120f2a', '#322850', '#f08a54'), wood=['#0a0d28', '#161f38', '#33363e', '#8a5a3c', '#ffae5c'], amb='#8a5ac0', gem=.82, lamp=1., star=.18, mist=.6, river=['#3c2a70', '#c0507c', '#ffbe70']),
    night=dict(sky=['#030617', '#081236', '#0f2458', '#1c4480', '#3f7cb0'], sun=(.205, .13), sc='#bcd4ff', ss=.26, halo=.40, disc=46, cl=['#060d28', '#122650', '#2a4c80', '#6a94c4', '#d4e8ff'], hz='#234e84', far=('#0a1638', '#16305e', '#5a86bc'), rock=('#050a1c', '#13223e', '#5c84ae'), wood=['#030a18', '#081c2c', '#123a44', '#2c6a6c', '#7cc8c0'], amb='#2c5cb0', gem=1., lamp=1., star=1., mist=.55, river=['#0a1c44', '#2a5c9c', '#a8d4ff']))

def scene(key):
    shape, time = key.split('-'); P, T = LAY[shape], TIME[time]; W, H, s, R, hor, ter = P['w'], P['h'], P['s'], P['R'], P['hor'], P['ter']; cx, cy = P['c']; wide = shape == 'wide'
    k = Kit(W, H, P['seed']); sd = 21000 + P['seed'] * 100; rr = np.random.default_rng(sd); one = np.ones(3, np.float32); flat = lambda c: hexc(c) * one; night, day = time == 'night', time == 'day'
    sx, sy = T['sun'][0] * W, T['sun'][1] * H
    if not wide: sx, sy = {'dawn': (150, 490), 'day': (830, 150), 'dusk': (830, 520), 'night': (190, 210)}[time]
    SUN = lambda **a: dict(dict(x=sx, y=sy, c=T['sc'], s=T['ss'], r=2600 * s, z=700 * s, lo=.18, hi=.86), **a); GEM = lambda **a: dict(dict(x=cx, y=cy, c='#5cc4ff', s=.50 * T['gem'], r=330 * s, z=70 * s, lo=.02, hi=.7), **a)
    nsun = k.fall(sx, sy, 520 * s, 330 * s); ngem = k.fall(cx, cy, 300 * s)
    # ---------------------------------------------------------------- sky
    k.img[:] = ramp(np.clip(k.y / (hor * 1.02), 0, 1) ** .95 * (.92 if night else 1) + nsun * (.10 if not day else .02), T['sky'])
    if T['star']:
        N = int((1500 if wide else 1000) * T['star']); st = dots(k, zip(rr.uniform(0, W, N), hor * rr.random(N) ** 1.3 * .95), .35, 1.35, sd + 1, (.12, .95)); k.glow(st * ss(hor, hor * .35, k.y) * (1 - nsun), '#e4efff', 1.)
    if night: # a river of stars, and curtains of light behind the crystal
        ax = (k.x - W * .62) * .52 + (k.y - hor * .32) * .86; n1, n2 = k.noise(210 * s, 6, sd + 2, gain=.58), k.noise(56 * s, 5, sd + 3); mw = np.exp(-((ax + (n1 - .5) * 190 * s) / (120 * s)) ** 2) * ss(hor, hor * .3, k.y); k.glow(mw * ss(.32, .72, n1 * .6 + n2 * .4) * .62, '#7c94ea', .8); k.glow(mw * ss(.56, .74, n2) * .5, '#e2d4ff', .7)
        for i, (x0, yb, col, a) in enumerate(((.38, .80, '#38e0c0', .50), (.60, .72, '#4a9cff', .46), (.14, .86, '#5a78f0', .28))):
            c = yb * hor + np.sin(k.x / (250 * s) + i * 2.1) * 34 * s + (k.noise(300 * s, 3, sd + 6 + i, sy=6) - .5) * 210 * s; q = (c - k.y) / (250 * s); f = np.where(q > 0, np.exp(-q * 2.3), 0) * ss(0, .05, q) * (.45 + .75 * k.noise(30 * s, 4, sd + 9 + i, sx=.6, sy=16)) * np.exp(-((k.x - x0 * W) / (W * .23)) ** 2); k.glow(f * a, col, 1.)
    d0 = np.hypot(k.x - sx, k.y - sy); q = T['disc'] * s
    if night: # the moon, two days past full
        disc = ss(q + 1.2, q - 1.2, d0); cr = k.noise(34 * s, 4, sd + 12); term = ss(-.75, .35, (k.x - sx) / q * -.8 + (k.y - sy) / q * -.2 + .35); k.put(disc, flat('#8fa8c8'), ramp(np.clip((.86 - .5 * ss(.48, .66, cr)) * (.25 + .75 * term), 0, 1), ['#101c3c', '#7c98c4', '#e4f0ff', '#ffffff']) * .95); k.glow(k.fall(sx, sy, 90 * s) ** 1.3 * (1 - disc), '#86b0f0', .55)
    else: k.glow(ss(q * 1.1, q * .9, d0), '#fff8e4', 1.); k.glow(k.fall(sx, sy, 95 * s) ** 1.3, T['sc'], T['halo']); k.glow(k.fall(sx, sy, 420 * s, 200 * s) ** 1.4, T['sc'], T['halo'] * .5); k.glow(rays(k, sx, sy, sd + 13, 480 * s, 60 * s, 330 * s, 64, .34, .8) * .5, T['sc'], .5 if not day else .25)
    d, lit = k.clouds(330 * s, sd + 14, (sx, sy), sy=.30 if not day else .42, warp=1.25, step=30); cov = (.50, .70) if not day else (.53, .66); dens = ss(*cov, d) * ss(hor + 20, hor - 120 * s, k.y) * (1 - .55 * k.blob(cx, cy, 330 * s, 260 * s, .6))
    k.img = mix(k.img, ramp(np.clip(lit * (.42 + .75 * nsun + (.25 if day else 0)), 0, 1), T['cl']), dens * (.86 if not night else .55)); k.em *= (1 - dens * (.75 if night else .5))[..., None]; k.glow(dens * ss(.6, 1., lit) * nsun, T['sc'], .5 if not day else .15)
    if not night: puffs(k, bank(k, hor - 40 * s, 46 * s, (66 if day else 44) * s, sd + 16), T['cl'], (sx, sy if not day else sy - 200), sd + 17, gain=(.45, 1.) if not day else (.72, 1.1), reach=700 * s, fade=.9)
    # ---------------------------------------------------------------- far country
    def peaks(b, h0, h1, wd, seed, pal, hz, hc, snow=0.):
        g = np.random.default_rng(seed); ps = []; x = -100
        while x < W + 100: w = wd * s * g.uniform(.7, 1.45); h = g.uniform(h0, h1) * s * (.42 + .58 * min(1, abs(x - cx) / (560 * s))); ps.append(np.array([(x - w, b + 90), (x - w * .55, b - h * .36), (x - w * .3, b - h * .66), (x - w * .1, b - h * .9), (x, b - h), (x + w * .13, b - h * .84), (x + w * .34, b - h * .58), (x + w * .62, b - h * .27), (x + w, b + 90)])); x += w * g.uniform(.55, 1.)
        m = k.rough(np.clip(sum(k.poly(p) for p in ps), 0, 1), 9 * s, 42 * s, seed); n, c, v = k.facets(54 * s, seed + 1, .6, 1.7, tilt=1.1); k.solid(m, n, pal, [SUN(s=T['ss'] * 1.1)], crack=.82 + .18 * c, val=v)
        if snow: sn = m * ss(.10, .55, (b - k.y) / (h1 * s) - .42 + (k.noise(26 * s, 4, seed + 3) - .5) * .7) * (.55 + .45 * ss(-.4, .5, n[..., 0] * np.sign(sx - k.x))); k.img = mix(k.img, ramp(np.clip(.55 + n[..., 0] * np.sign(sx - cx) * .5, 0, 1), [T['cl'][1], T['cl'][3], T['cl'][4]]), sn * snow)
        k.haze(m * hz * (.35 + .65 * ss(b - h1 * s, b, k.y)), hc); return m
    peaks(hor + 10, 130, 300, 150, sd + 20, T['far'], .55, T['hz'], .8); peaks(hor + 30, 60, 170, 130, sd + 22, tuple(T['rock']), .42, T['hz'])
    # the valley floor: rows of forest, paler with distance, and a river that carries the sky
    far, near = np.array(hexc(T['hz'])), 0
    gy = lambda t: hor + 26 * s + t ** 1.35 * (H - hor); rows = 15; HX = [np.random.default_rng(sd + 33 + q).uniform(-1, 1, 12) for q in range(rows)]; hill = lambda x, i: np.interp(x / W * 11, np.arange(12), HX[i]) * (30 + 3.2 * i) * s * min(1, .55 + i * .1) - (26 * s if i < 3 else 0)
    k.img = mix(k.img, ramp(np.clip((k.y - hor) / (H - hor), 0, 1), [T['wood'][2], T['wood'][1], T['wood'][0]]), ss(hor + 22 * s, hor + 34 * s, k.y))
    rivx = (lambda y: cx + (-150 * math.sin((y - hor) / (H - hor) * 5.2 + .35) * (.2 + 1.5 * (y - hor) / (H - hor)) + 120 * (y - hor) / (H - hor)) * s * (1 if wide else .62)); rivw = lambda y: (5 + 150 * ((y - hor) / (H - hor)) ** 1.25) * s
    ys = np.linspace(hor + 34 * s, H + 10, 70); riv = k.rough(k.poly([(rivx(y) - rivw(y), y) for y in ys] + [(rivx(y) + rivw(y), y) for y in ys[::-1]]), 9 * s, 34 * s, sd + 30)
    rip = k.noise(30 * s, 4, sd + 31, sx=3.2, sy=.22); tone = np.clip(1.05 - (k.y - hor) / (H - hor) * 1.0 + (rip - .5) * .9, 0, 1); k.put(riv, ramp(tone, T['river'])); k.glow(riv * ss(.52, .70, rip) * k.fall(cx, hor + 150 * s, 330 * s, 420 * s), '#6cc8ff', .55 * T['gem']); k.glow(riv * ss(.55, .72, rip) * k.fall(sx, hor + 60 * s, 420 * s, 260 * s), T['sc'], .55 if not day else .4)
    WC = [T['wood'][0], T['wood'][1], T['wood'][2], T['wood'][3], T['wood'][4]]
    for i in range(rows):
        t = i / (rows - 1); y0 = gy(t * .93); size = .30 + 1.15 * t; TR, C = [], []; stepx = (24 + 74 * t) * s
        for x in np.arange(-60, W + 60, stepx * .62):
            x = x + rr.normal(0, stepx * .22); y = y0 + rr.normal(0, 5 + 12 * t) * s + float(hill(x, i)); gap = abs(x - rivx(y)) - rivw(y); rad = stepx * rr.uniform(.52, .92)
            if gap < rad * .8 and y > hor + 30 * s: continue
            TR.append((x, y, rad)); C.append((x, y - rad * .22, rad * .86, float(np.clip(rr.normal(.50, .12), .2, .85))))
        TR.sort(key=lambda q: q[1]); C.sort(key=lambda q: q[1]); before = k.img.copy() if t < .75 else None; lx, ly = (sx, sy - 700 * s) if day else (sx, sy - 260 * s)
        puffs(k, TR, WC[:4], (lx, ly), sd + 40 + i, gain=(.40, .92) if not night else (.35, .80), reach=1500 * s, soft=.22, wob=.42); dabs(k, C, WC, (lx, ly), sd + 60 + i, size=max(.42, size * .8) * s, per=13 if t < .4 else 20, lift=-.02)
        if t < .75: ch = np.clip(np.abs(k.img - before).max(-1) * 30, 0, 1); k.haze(cv2.GaussianBlur(ch, (0, 0), 1.) * (1 - t) ** 1.7 * .66, T['hz'])
        if i in (1, 3, 5, 8, 11): m = np.exp(-((k.y - y0 - 22 * s) / ((18 + 34 * t) * s)) ** 2) * ss(.38, .72, k.noise(280 * s, 4, sd + 80 + i, sy=.2)); k.haze(m * T['mist'] * .8, T['hz'], .05)
    # ---------------------------------------------------------------- the terrace the crystal hangs over: a round stone stage on its own rock
    tx, ty = cx, ter; RK = T['rock']; L = [SUN(), GEM(r=420 * s, s=.55 * T['gem'], z=120 * s)]
    spur = k.rough(k.poly([(tx - 262 * s, ty + 4 * s), (tx + 262 * s, ty + 4 * s), (tx + 250 * s, ty + 70 * s), (tx + 214 * s, ty + 120 * s), (tx + 196 * s, ty + 230 * s), (tx + 128 * s, ty + 330 * s), (tx + 92 * s, ty + 470 * s), (tx - 100 * s, ty + 470 * s), (tx - 146 * s, ty + 340 * s), (tx - 210 * s, ty + 220 * s), (tx - 226 * s, ty + 110 * s), (tx - 256 * s, ty + 60 * s)]), 12 * s, 46 * s, sd + 90)
    n, c, v = k.facets(56 * s, sd + 91, .55, 1.9, tilt=1.1); n2, c2, _ = k.facets(20 * s, sd + 92, .6, 1.7, tilt=.9); k.solid(spur, n * .9 + n2 * .4 + np.stack([(k.x - tx) / (300 * s), 0 * k.x], -1).astype(np.float32) * .7, RK, L, crack=.55 + .45 * c * (.7 + .3 * c2), val=v)
    for x, w0 in ((-120, 9), (96, 12)): f = k.poly([(tx + (x - w0) * s, ty + 60 * s), (tx + (x + w0) * s, ty + 60 * s), (tx + (x + w0 * 2.4) * s, ty + 430 * s), (tx + (x - w0 * 1.8) * s, ty + 430 * s)]); q = k.noise(9 * s, 3, sd + 94, sx=.5, sy=14); f = f * ss(.25, .55, q + .1); k.put(f * .95, ramp(q, [T['river'][0], T['river'][1], '#ffffff'])); k.glow(f * ss(.5, .8, q) * ngem, '#9cdcff', .5 * T['gem'])
    k.haze((k.fall(tx - 122 * s, ty + 424 * s, 74 * s, 34 * s) + k.fall(tx + 100 * s, ty + 424 * s, 78 * s, 36 * s)).clip(0, 1) ** 1.4 * .85, T['river'][2], .15)
    base = [(tx + rr.normal(0, 150 * s), ty + 486 * s - abs(rr.normal(0, 46 * s)), 34 * s * rr.uniform(.8, 1.4), rr.uniform(.35, .7)) for _ in range(46)]; dabs(k, base, T['wood'], (sx, sy - 300), sd + 93, size=1.0 * s, per=26)
    def slab(y, w, h, tw, seed): # one round step: a lit top and a carved rim
        rim = np.clip(k.poly([(tx - w, y), (tx + w, y), (tx + w, y + h), (tx - w, y + h)]) + k.poly([(tx + w * math.cos(a), y + h + w * tw * math.sin(a)) for a in np.linspace(0, math.pi, 60)]), 0, 1); u = np.clip((k.x - tx) / w, -.96, .96); a = np.arcsin(u); blk = np.abs(np.mod(a * 9, 1) - .5); wear = k.noise(18 * s, 4, seed); k.solid(rim, np.stack([u / np.sqrt(1 - u * u), 0 * u + .1], -1).astype(np.float32) + k.slope(wear * 6, .7), RK, L, occ=.62 + .38 * ss(.0, .05, .5 - blk), val=wear)
        top = k.poly([(tx + w * math.cos(a), y + w * tw * math.sin(a)) for a in np.linspace(0, 6.283, 120)]); X, Y = (k.x - tx) / w, (k.y - y) / (w * tw); r = np.hypot(X, Y); an = np.arctan2(Y, X); jo = np.minimum(np.abs(np.mod(r * 5, 1) - .5), 0 * r + 1); se = np.abs(np.mod(an * 12 / 3.14159 + np.floor(r * 5) * .5, 1) - .5); k.solid(top, np.stack([X * .1, Y * .1 - .85], -1).astype(np.float32) + k.slope(k.noise(16 * s, 4, seed + 1) * 5, .7), RK, L + [GEM(r=300 * s, s=.30 * T['gem'], z=20 * s, lo=-.4, hi=.6)], occ=.66 + .34 * ss(.02, .07, .5 - jo) * ss(.01, .05, .5 - se), val=k.noise(24 * s, 3, seed + 2)); return rim, top, r, an
    slab(ty + 26 * s, 262 * s, 34 * s, .20, sd + 100); slab(ty + 2 * s, 212 * s, 20 * s, .20, sd + 104); rm, top, r, an = slab(ty - 20 * s, 160 * s, 18 * s, .20, sd + 108)
    ring = top * (np.exp(-((r - .74) / .018) ** 2) + np.exp(-((r - .40) / .022) ** 2) + ss(.40, .42, r) * ss(.74, .72, r) * np.exp(-(np.abs(np.mod(an * 4 / 3.14159, 1) - .5) / .022) ** 2)); k.glow(np.clip(ring, 0, 1), '#58c4ff', .95 * max(.55, T['gem'])); k.glow(cv2.GaussianBlur(ring.astype(np.float32), (0, 0), 7 * s) * 1.4, '#2c8cff', .7 * T['gem']); k.glow(top * k.blob(tx, ty - 20 * s, 90 * s, 22 * s, .8), '#a8e8ff', .8 * T['gem'])
    # four standing stones around the stage, each with a lit groove
    def stone(x, y, w, h, lean, seed, glow, L=L, pal=RK, notch=True):
        c0, s0 = math.cos(lean), math.sin(lean); Q = lambda u, v: (x + u * c0 - v * s0, y + u * s0 + v * c0); m = k.rough(k.poly([Q(-w, 6 * s), Q(-w * .92, -h * .5), Q(-w * .80, -h * .86), Q(-w * .30, -h), Q(w * .55, -h * .95), Q(w * .80, -h * .82), Q(w * .92, -h * .45), Q(w, 6 * s)]), 3.2 * s, 22 * s, seed); X, Y = (k.x - x) * c0 + (k.y - y) * s0, -(k.x - x) * s0 + (k.y - y) * c0; side = ss(w * .22, w * .34, X); n, c, v = k.facets(max(w * .9, 14 * s), seed + 1, .8, 1.5, tilt=.55); wear = k.noise(12 * s, 4, seed + 2)
        k.img *= (1 - .35 * cv2.GaussianBlur(m, (0, 0), 6 * s) * (1 - m))[..., None]; k.solid(m, n * .5 + np.stack([side * 1.5 - .45, 0 * X - .05], -1).astype(np.float32) + k.slope(wear * 7, .8), pal, L, crack=.6 + .4 * c, val=v)
        g = np.zeros((H, W), np.uint8); mid = -w * .30; yy = [-h * a for a in (.16, .34, .42, .60, .68, .80)]; line = lambda A, B, t: cv2.line(g, tuple(int(q * 16) for q in Q(*A)), tuple(int(q * 16) for q in Q(*B)), 255, t, cv2.LINE_AA, 4); t = max(1, round(w * .10)); line((mid, yy[0]), (mid, yy[1]), t); line((mid, yy[1]), (mid - w * .26, yy[2]), t); line((mid, yy[1]), (mid + w * .26, yy[2]), t); line((mid - w * .26, yy[2]), (mid, yy[3]), t); line((mid + w * .26, yy[2]), (mid, yy[3]), t); line((mid, yy[3]), (mid, yy[5]), t); g = g.astype(np.float32) / 255 * m
        k.glow(g, '#8cdcff', glow); k.glow(cv2.GaussianBlur(g, (0, 0), w * .16) * 2.2, '#2c90ff', glow * .8); k.glow(k.rim(m, sx - x, min(sy - y, -20), 2.6 * s, seed + 5) * .8, T['sc'], .75 * min(1, T['ss'])); return m
    for x, y, w, h, l in ((-214, 22, 19, 128, -.10), (214, 24, 19, 118, .11), (-128, -8, 14, 92, -.05), (130, -8, 14, 98, .06)): stone(tx + x * s, ty + y * s, w * s, h * s, l, sd + 120 + int(x), .9 * max(.6, T['gem']))
    # ---------------------------------------------------------------- the crystal: two halves held apart, and a broken ring of stone turning around them
    k.glow(k.fall(cx, cy, 230 * s, 240 * s) ** 1.6, '#1f7cff', .72 * T['gem']); k.glow(k.fall(cx, cy, 70 * s, 130 * s) ** 1.6, '#8cdcff', .55 * T['gem'])
    beam = np.exp(-((k.x - cx) / (15 * s + np.clip(k.y - cy, 0, None) * .10)) ** 2) * ss(cy + R * .8, cy + R * 1.05, k.y) * ss(ty + 4 * s, ty - 40 * s, k.y); k.glow(beam, '#7cd0ff', .62 * T['gem'])
    BL = [SUN(), GEM(r=230 * s, z=10 * s, s=.6 * max(.7, T['gem']))]
    def chunk(a, R0, asp, ang, sz, part, seed): # a carved block of the ring
        x, y = R0 * math.cos(a), R0 * asp * math.sin(a); px, py = cx + x * math.cos(ang) - y * math.sin(ang), cy + x * math.sin(ang) + y * math.cos(ang); ta = math.atan2(asp * math.cos(a) * math.cos(ang) - math.sin(a) * math.sin(ang), -math.sin(a) * math.cos(ang) - asp * math.cos(a) * math.sin(ang)); ln = sz * (.42 + .80 * math.hypot(math.sin(a), asp * math.cos(a))); d = sz * (.60 + .12 * math.sin(a)); co, si = math.cos(ta), math.sin(ta); Q = lambda u, v: (px + u * co - v * si, py + u * si + v * co)
        m = k.rough(k.poly([Q(-ln, -d * .8), Q(-ln * .8, -d), Q(ln * .85, -d), Q(ln, -d * .7), Q(ln * .95, d * .8), Q(ln * .7, d), Q(-ln * .85, d), Q(-ln, d * .6)]), 2. * s, 14 * s, seed); X, Y = (k.x - px) * co + (k.y - py) * si, -(k.x - px) * si + (k.y - py) * co; f = Y / d; nn = np.stack([-si * f * 1.2 + co * X / ln * .3, co * f * 1.2 + si * X / ln * .3], -1).astype(np.float32); wear = k.noise(11 * s, 4, seed + 1)
        if part: k.img *= (1 - .45 * cv2.GaussianBlur(m, (0, 0), 5 * s) * (1 - m))[..., None]; k.em *= (1 - .4 * cv2.GaussianBlur(m, (0, 0), 4 * s) * (1 - m))[..., None]
        k.solid(m, nn + k.slope(wear * 6, .8), RK, BL, val=wear); g = m * np.exp(-((f - .05) / .13) ** 2) * ss(ln * .82, ln * .72, np.abs(X)); k.glow(g, '#9ce4ff', .9 * max(.6, T['gem'])); k.glow(k.rim(m, sx - px, min(sy - py, -30), 2.2 * s, seed + 2) * .8, T['sc'], .8 * min(1, T['ss']))
    def crown(part):
        r0 = np.random.default_rng(sd + 140); A = [i * 6.283 / 17 + r0.normal(0, .03) for i in range(17)]
        for i, a in enumerate(A):
            if i in (2, 10): continue # the gaps where it broke
            if (math.sin(a) > 0) == bool(part): chunk(a, R * 1.42, .23, -.17, (27 + r0.uniform(-3, 5)) * s, part, sd + 150 + i)
    crown(0)
    def gem(pts, tri, ox, oy, sc, rot0, seed, bright=1.): # flat cut faces, each its own depth of blue
        co, si = math.cos(rot0), math.sin(rot0); V = [(ox + (x * co - y * si) * sc, oy + (x * si + y * co) * sc) for x, y in pts]; g = np.random.default_rng(seed); al = np.zeros((H, W), np.float32); st = k.noise(20 * s, 4, seed, sx=.5, sy=5); fl = k.noise(46 * s, 4, seed + 1)
        for f, tone in tri:
            m = k.poly([V[i] for i in f]); q = np.array([V[i] for i in f]).mean(0); lx, ly = (k.x - q[0]) / (R * .5), (k.y - q[1]) / (R * .8); heart = np.exp(-(((k.x - ox) / (sc * .30)) ** 2 + ((k.y - oy) / (sc * .62)) ** 2)); v = np.clip(tone + (st - .5) * .42 + (fl - .5) * .30 - ly * .10 + lx * .06 + heart * .26, 0, 1); col = ramp(v, ['#020c3a', '#083a9c', '#127ee0', '#5cd0ff', '#f0fdff']); b = .30 + .62 * T['gem']; k.put(m, col * (.62 if night else .74), col * b * bright); al = np.maximum(al, m)
        ed = np.zeros((H, W), np.uint8)
        for f, _ in tri:
            for i, j in zip(f, f[1:] + f[:1]): cv2.line(ed, tuple(int(q * 16) for q in V[i]), tuple(int(q * 16) for q in V[j]), 255, 1, cv2.LINE_AA, 4)
        e = cv2.GaussianBlur(ed.astype(np.float32) / 255, (0, 0), .7 * s); k.glow(e * al * 1.1, '#d8f6ff', .75 * bright); k.glow(k.rim(al, sx - ox, min(sy - oy, -40), 3 * s, seed + 3) * .9, '#ffffff' if day or night else T['sc'], .9); return al
    # upper and lower half; numbers are corner points, then faces with their tone
    UP = [(0, -1), (-.30, -.52), (-.08, -.44), (.17, -.47), (.34, -.55), (-.36, -.16), (-.12, .02), (.10, -.10), (.38, -.22), (-.02, .10)]
    gem(UP, [([0, 1, 2], .44), ([0, 2, 3], .80), ([0, 3, 4], .34), ([1, 5, 6, 2], .30), ([2, 6, 9, 7, 3], .66), ([3, 7, 8, 4], .24)], cx - 4 * s, cy - R * .10, R * 1.02, -.03, sd + 170)
    LO = [(-.33, .02), (-.10, .20), (.10, .08), (.36, -.04), (-.28, .36), (-.04, .44), (.18, .36), (.30, .28), (.03, 1.02), (.0, .28)]
    gem(LO, [([0, 4, 5, 1], .36), ([1, 5, 6, 2], .74), ([2, 6, 7, 3], .30), ([4, 8, 5], .26), ([5, 8, 6], .56), ([6, 8, 7], .18)], cx + 6 * s, cy + R * .10, R * 1.0, .04, sd + 175)
    core = k.fall(cx, cy + R * .06, 34 * s, 20 * s) ** 1.5; k.glow(core, '#eafaff', .95); k.glow(np.exp(-((k.y - cy - R * .06) / (3 * s)) ** 2) * np.exp(-np.abs(k.x - cx) / (120 * s)), '#a8e8ff', .75 * T['gem']); k.glow(rays(k, cx, cy, sd + 178, 250 * s, 50 * s, 190 * s) * .6, '#5cb8ff', .55 * T['gem'])
    SH = [(0, -1), (-.42, -.1), (.05, .06), (.40, -.2), (.06, 1)]
    for i, (a, q, z, ro) in enumerate(((2.55, 1.02, .20, .3), (-.55, .98, .17, -.35), (.62, 1.0, .14, .5), (3.75, 1.1, .13, -.2), (-1.18, 1.22, .10, .15))): gem(SH, [([0, 1, 2], .5), ([0, 2, 3], .72), ([1, 4, 2], .3), ([2, 4, 3], .46)], cx + math.cos(a) * R * q, cy + math.sin(a) * R * q, R * z, ro, sd + 180 + i, .85)
    crown(1)
    n0 = 90; e = dots(k, zip(rr.normal(cx, 190 * s, n0), rr.normal(cy + 40 * s, 170 * s, n0)), .7, 2.2, sd + 190); k.glow(e, '#c4f0ff', .95 * T['gem']); k.glow(cv2.GaussianBlur(e, (0, 0), 4 * s) * 3, '#4cacff', .7 * T['gem'])
    # ---------------------------------------------------------------- close by: old pillars on either side, ferns and flowers along the bottom, leaves over the top corners
    NL = [SUN(s=T['ss'] * .95), GEM(r=900 * s, s=.30 * T['gem'], z=200 * s)]; lamps = []
    def ledge(pts, seed): return crag(k, pts, seed, RK, NL, s, (sx - W / 2 + .1, -300), T['sc'], size=92, rims=.55)
    if wide:
        ledge([(-20, 985), (90, 960), (200, 1000), (270, 1010), (330, 1080), (420, 1130), (470, 1230), (620, 1300), (700, 1420), (-20, 1420)], sd + 200); ledge([(2260, 940), (2150, 950), (2060, 985), (1960, 990), (1900, 1060), (1810, 1120), (1770, 1220), (1620, 1300), (1540, 1420), (2260, 1420)], sd + 204)
        PL = [(74, 1000, 58, 640, -.012), (236, 1040, 34, 420, .03), (2168, 975, 60, 610, .012), (1996, 1025, 36, 450, -.03)]
    else:
        ledge([(-20, 1290), (60, 1280), (130, 1330), (170, 1420), (260, 1490), (300, 1600), (400, 1690), (430, 1820), (-20, 1820)], sd + 200); ledge([(1020, 1240), (940, 1255), (880, 1310), (850, 1400), (760, 1480), (720, 1600), (620, 1690), (590, 1820), (1020, 1820)], sd + 204)
        PL = [(38, 1310, 40, 520, -.02), (962, 1280, 42, 560, .02)]
    for i, (x, y, w, h, l) in enumerate(PL):
        stone(x, y, w, h, l, sd + 210 + i * 7, .9 * max(.5, T['gem']), L=NL)
        for a in range(3): b = k.poly([(x - w * 1.02, y - h * (.12 + a * .33)), (x + w * 1.02, y - h * (.125 + a * .33)), (x + w * 1.02, y - h * (.125 + a * .33) + 13 * s), (x - w * 1.02, y - h * (.12 + a * .33) + 13 * s)]) if a != 1 else None; 
        ivy = [(x + rr.normal(0, w * .7), y - abs(rr.normal(0, h * .22)) + 12 * s, rr.uniform(10, 24) * s, rr.uniform(.3, .75)) for _ in range(34)]; dabs(k, ivy, T['wood'], (sx, sy), sd + 240 + i, size=.95 * s, per=16)
        if T['lamp']: # a small fire bowl at the foot, lit from dusk to dawn
            fx, fy = x + (1 if x < W / 2 else -1) * (w + 46 * s), y + 14 * s; bowl = k.poly([(fx - 24 * s, fy - 44 * s), (fx + 24 * s, fy - 44 * s), (fx + 13 * s, fy - 22 * s), (fx + 5 * s, fy + 8 * s), (fx - 5 * s, fy + 8 * s), (fx - 13 * s, fy - 22 * s)]); fl = np.zeros((H, W), np.float32)
            for dx, hh, ww in ((0, 62, 15), (-11, 38, 9), (12, 44, 9)): fl = np.maximum(fl, k.poly([(fx + (dx - ww) * s, fy - 44 * s), (fx + (dx - ww * .6) * s, fy - (44 + hh * .45) * s), (fx + dx * 1.2 * s, fy - (44 + hh) * s), (fx + (dx + ww * .7) * s, fy - (44 + hh * .4) * s), (fx + (dx + ww) * s, fy - 44 * s)]))
            fl = k.rough(fl, 3 * s, 12 * s, sd + 250 + i); k.glow(k.fall(fx, fy - 60 * s, 120 * s) ** 1.6, '#ff8a34', .75 * T['lamp']); k.put(fl, flat('#ff9c3c'), ramp(np.clip((k.y - fy + 106 * s) / (62 * s), 0, 1), ['#ff6a1c', '#ffb040', '#fff4c4']) * .95 * T['lamp']); k.solid(bowl, k.slope(k.puff(bowl, 12 * s), 1.4), RK, [dict(x=fx, y=fy - 90 * s, c='#ffa04c', r=60 * s, z=20, s=.6)])
    # a carpet of leaves and flowers along the ledges
    def carpet(edge, n, seed):
        g = np.random.default_rng(seed); L0 = []
        for _ in range(n): x = g.uniform(-20, W + 20); y = edge(x) + abs(g.normal(0, 70 * s)); L0.append((x, y, g.uniform(20, 42) * s, g.uniform(.2, .72)))
        dabs(k, sorted([c for c in L0 if c[1] < H + 40], key=lambda c: c[1]), T['wood'], (sx, sy - 200), seed + 1, size=1.35 * s, per=17); fl = [(c[0] + g.normal(0, 16) * s, c[1] - g.uniform(4, 22) * s) for c in L0 if g.random() < .30]; bl = '#8fdcff' if night else '#bfe4ff'; e = dots(k, fl, 2.2 * s, 4.6 * s, seed + 2, (.7, 1.)); k.put(e * (.9 if not night else .6), flat(bl) * (1. if day else .85)); k.glow(e, '#7cd0ff', (.55 if night else .22) * T['gem']); k.glow(cv2.GaussianBlur(e, (0, 0), 6 * s) * 2, '#3c9cff', (.5 if night else .08) * T['gem'])
    if wide: carpet(lambda x: 1040 + 330 * ss(0, 620, x) if x < W / 2 else 1020 + 350 * ss(0, 640, W - x), 330, sd + 260)
    else: carpet(lambda x: 1350 + 420 * ss(0, 420, x) if x < W / 2 else 1310 + 460 * ss(0, 420, W - x), 230, sd + 260)
    def hang(x0, y0, dx, seed, n): # a branch leaning in from a top corner
        g = np.random.default_rng(seed); C = []
        for i in range(n): u = g.random() ** 1.25; C.append((x0 + dx * u * s, y0 + (g.normal(0, 34) + 46 * (1 - u) + 64 * u * u) * s, g.uniform(16, 34) * s, g.uniform(.05, .52)))
        P0 = smooth([(x0, y0 - 30 * s), (x0 + dx * .35 * s, y0 + 4 * s), (x0 + dx * .7 * s, y0 + 22 * s), (x0 + dx * s, y0 + 66 * s)], 40); w0 = np.linspace(13, 2, 40) * s; br = k.poly(np.concatenate([P0 + np.stack([0 * w0, w0], 1), (P0 - np.stack([0 * w0, w0], 1))[::-1]])); k.put(br, flat(T['rock'][0]))
        dabs(k, C, T['wood'], (sx, sy), seed + 1, size=1.25 * s, per=22)
    if wide: hang(-20, 20, 430, sd + 280, 120); hang(W + 20, 0, -400, sd + 284, 110)
    else: hang(-20, 40, 250, sd + 280, 44); hang(W + 20, 20, -230, sd + 284, 40)
    if time in ('dawn', 'day', 'dusk'): # birds crossing the valley
        g = np.random.default_rng(sd + 290); bx, by = (W * .30, hor * .62) if wide else (W * .30, hor * .80)
        for i in range(9): x, y, q = bx + g.normal(0, 105) * s, by + g.normal(0, 40) * s, g.uniform(6, 12) * s; p = np.array([(x - q, y - q * .35), (x - q * .45, y - q * .55), (x, y), (x + q * .45, y - q * .55), (x + q, y - q * .3)]); m = np.zeros((H, W), np.uint8); cv2.polylines(m, [np.int32(p * 16)], False, 230, max(1, round(1.6 * s)), cv2.LINE_AA, 4); k.put(m.astype(np.float32) / 255, flat('#fbfdff' if day else T['rock'][0]))
    if night: # fireflies low in the valley
        n = 120; e = dots(k, zip(rr.uniform(0, W, n), rr.uniform(hor + 200 * s, H, n)), .8, 2.4, sd + 292, (.3, 1.)); k.glow(e, '#ffe9a0', .9); k.glow(cv2.GaussianBlur(e, (0, 0), 5 * s) * 3, '#c8e060', .6)
    k.detail = np.clip(1.3 * k.blob(cx, cy, R * 1.8, R * 1.7, .35) + 1. * k.blob(tx, ty, 330 * s, 130 * s, .4) + sum(.8 * k.blob(x, y - h * .5, w * 3, h * .8, .4) for x, y, w, h, _ in PL) + .15, 0, 1); vignette(k, cx, .42, .22)
    return k, np.zeros((H, W, 3), np.float32), None
