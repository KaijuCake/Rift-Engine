"""Calm: the oldest tree in the world, standing in still water under a huge moon."""
from brush import *
from scipy.interpolate import splprep, splev

LAY = dict(
    wide=dict(w=2070, h=900, s=1.0, hor=566, moon=(1010, 232, 158), foot=(1330, 588), crown=(1390, 205, 440, 185), shrine=(1700, 560, 1.0), seed=3),
    tall=dict(w=900, h=1395, s=1.08, hor=842, moon=(212, 478, 138), foot=(590, 868), crown=(570, 440, 330, 215), shrine=(792, 836, .78), seed=5))

def limb(k, pts, w0, w1, seed, n=70): # a tapering, knotted limb
    p = np.array(pts, float); tck, _ = splprep([p[:, 0], p[:, 1]], s=0, k=min(3, len(p) - 1)); u = np.linspace(0, 1, n); X, Y = splev(u, tck); dx, dy = splev(u, tck, der=1); L = np.hypot(dx, dy) + 1e-6
    r = np.random.default_rng(seed); g = np.interp(u * 9, np.arange(11), r.normal(0, .13, 11)); w = (w0 + (w1 - w0) * u ** .8) * (1 + g); nx, ny = -dy / L, dx / L
    return np.concatenate([np.stack([X + nx * w, Y + ny * w], 1), np.stack([X - nx * w, Y - ny * w], 1)[::-1]]), np.stack([X, Y, w], 1)

def scene(shape):
    P = LAY[shape]; W, H, s, hor = P['w'], P['h'], P['s'], P['hor']; k = Kit(W, H, P['seed']); sd = 5000 + P['seed'] * 100; r = np.random.default_rng(sd); mx, my, mr = P['moon']; fx, fy = P['foot']; cx, cy, crx, cry = P['crown']; mr *= s if shape == 'wide' else 1
    M = lambda **a: dict(x=mx, y=my, **a); near = k.fall(mx, my, 430 * s, 330 * s)
    # ---- night sky around the moon
    k.img[:] = ramp(np.clip(k.y / hor, 0, 1) * .75 + near * .35, ['#050b1e', '#0a1c38', '#12405a', '#2c7a86', '#8ccfc4'])
    st = np.zeros((H, W), np.float32)
    for _ in range(420): x, y = r.uniform(0, W), r.uniform(0, hor * .8); cv2.circle(st, (int(x * 8), int(y * 8)), int(r.uniform(3, 11) * s), float(r.uniform(.2, 1)), -1, cv2.LINE_AA, 3)
    k.glow(st * (1 - near), '#d8f4ff', .9)
    d = np.hypot(k.x - mx, k.y - my); disc = ss(mr + 1.5, mr - 1.5, d); cr = k.noise(95 * s, 5, sd + 3); cr2 = k.noise(34 * s, 4, sd + 4); face = .74 + .5 * (cr2 - .5) - .27 * ss(.47, .60, cr) - .2 * ss(mr * .7, mr, d)
    k.put(disc, hexc('#5f8f9c') * np.ones(3, np.float32), ramp(np.clip(face, 0, 1), ['#1f5266', '#5fa0a8', '#c8ead6', '#fffbe6']) * .92)
    k.glow(ss(mr * 3.4, mr * .8, d) ** 2.2 * (1 - disc), '#7fd8d0', .62); k.glow(np.exp(-((d - mr * 1.75) / (14 * s)) ** 2) * .16, '#c8fff0', 1.)
    dn, lit = k.clouds(300 * s, sd + 10, (mx, my), sy=.34, warp=1.3, step=26); dens = (1 - .8 * ss(mr * 1.25, mr * .8, d)) * ss(.47, .68, dn) * ss(hor + 30, hor - 230 * s, k.y) ** .3
    k.img = mix(k.img, ramp(lit * (.25 + .95 * near), ['#07122a', '#143350', '#2f7484', '#93d6c8', '#f2ffe8']), dens * .85); k.em *= (1 - dens * .62)[..., None]; k.glow(dens * ss(.55, .95, lit) * near, '#bff5df', .55)
    # ---- far peaks, each paler than the one before, with falling water
    def peaks(x0, x1, base, h0, h1, wid, seed, pal, hz, hc, falls=()):
        rr = np.random.default_rng(seed); ps = []; x = x0; tops = []
        while x < x1:
            w = wid * rr.uniform(.6, 1.35); h = rr.uniform(h0, h1) * (.45 + .55 * min(1, abs(x - fx) / (W * .34))); q = [(-.62, 0), (-.5, .4), (-.42, .66), (-.25, .9), (-.05, 1), (.14, .96), (.3, .78), (.4, .5), (.5, .3), (.66, 0)]; ps.append(np.array([[x + a * w + rr.normal(0, .04) * w, base - b * h + rr.normal(0, .025) * h] for a, b in q] + [[x + w * .7, base + 60], [x - w * .7, base + 60]])); tops.append((x, h, w)); x += w * rr.uniform(.55, 1.0)
        m = k.rough(np.clip(sum(k.poly(p) for p in ps), 0, 1), 9 * s, 40 * s, seed); n, c, v = k.facets(52 * s, seed + 1, .5, 2.1, tilt=1.); k.solid(m, n + k.slope(k.puff(m, 60 * s), .8), pal, [M(c='#8fdcd8', r=560 * s, s=.85, z=80, lo=.18)], crack=.5 + .5 * c, val=v)
        gr = m * ss(.48, .62, k.noise(40 * s, 4, seed + 5) + .5 * np.clip(-k.rim(m, 0, 1, 3, seed), 0, 1) + .14 * ss(base, base - h1, k.y)); k.img = mix(k.img, k.img * hexc('#7fc08a') * 1.25, gr * .5)
        for fxx, top, wd in falls:
            f = k.poly([(fxx - wd * .5, base - top), (fxx + wd * .5, base - top), (fxx + wd * .9, base + 10), (fxx - wd * .9, base + 10)]); q = k.noise(12 * s, 3, seed + 7, sx=.5, sy=14); f = f * ss(.3, .6, q + .15) * m; k.put(f * .92, hexc('#7fc9cc') * np.ones(3, np.float32), ramp(q, ['#123c48', '#6fc8c8', '#eafff6']) * .75); k.haze(k.fall(fxx, base + 4, 46 * s, 26 * s) ** 1.5 * .85, '#a9e6dc', .4)
        k.haze(m * hz * (.35 + .65 * ss(base - h1 * .8, base, k.y)), hc)
    if shape == 'wide': fa, fb = [(330, 205, 26), (610, 120, 15)], [(150, 240, 38)]
    else: fa, fb = [(140, 170, 18)], []
    peaks(-60, W + 60, hor, 120 * s, 260 * s, 200 * s, sd + 20, ('#10294a', '#1f4c66', '#5fa8ac'), .62, '#3f8494'); peaks(-40, W + 40, hor + 4, 110 * s, 285 * s, 220 * s, sd + 31, ('#0a1e34', '#153a50', '#4a9490'), .42, '#286478', fa); peaks(-80, (W * .30 if shape == 'wide' else W * .16), hor + 8, 200 * s, 330 * s, 240 * s, sd + 42, ('#061626', '#0e2e40', '#397c78'), .24, '#1f566a', fb)
    mist = np.exp(-((k.y - hor + 14 * s) / (52 * s)) ** 2) * (.45 + .75 * k.noise(330 * s, 4, sd + 50, sy=.25)); k.haze(mist * .85, '#8fd6cc', .18)
    # ---- a low far shore and the island the tree stands on
    sh = k.rough(k.poly([(-10, hor + 6), (W * .1, hor - 12 * s), (W * .22, hor - 24 * s), (W * .36, hor - 8 * s), (W * .47, hor + 2), (W * .47, hor + 12), (-10, hor + 14)]), 9 * s, 24 * s, sd + 51); k.put(sh, ramp(k.noise(22 * s, 4, sd + 52), ['#07182a', '#10384a', '#2b6e6c'])); k.haze(sh * .35, '#4d9aa0')
    isl = k.rough(k.poly([(fx - 330 * s, hor + 22 * s), (fx - 210 * s, hor + 2 * s), (fx - 60 * s, hor - 16 * s), (fx + 160 * s, hor - 14 * s), (fx + 380 * s, hor - 10 * s), (fx + 620 * s, hor + 4 * s), (fx + 760 * s, hor + 26 * s), (fx + 300 * s, hor + 46 * s), (fx - 120 * s, hor + 44 * s)]), 8 * s, 30 * s, sd + 53); n, c, v = k.facets(24 * s, sd + 54, 1.4, .6, tilt=.8)
    k.solid(isl, n * .7 + np.array([-.15, -.45], np.float32), ('#06131f', '#123a3c', '#5aa884'), [M(c='#a8f5d0', r=520 * s, s=1.1, z=90)], crack=c, val=v)
    # ---- the shrine under the branches, warm against the blue
    qx, qy, q = P['shrine']; q *= s; F = dict(x=qx, y=qy - 34 * q, c='#ffb45c')
    def tier(y, w, h, roof): return k.poly([(qx - w * .36 * q, y * q + qy), (qx + w * .36 * q, y * q + qy), (qx + w * .36 * q, (y - h) * q + qy), (qx - w * .36 * q, (y - h) * q + qy)]), k.poly([(qx - w * .74 * q, (y - h + 5) * q + qy), (qx - w * .5 * q, (y - h - roof * .42) * q + qy), (qx - w * .16 * q, (y - h - roof) * q + qy), (qx + w * .16 * q, (y - h - roof) * q + qy), (qx + w * .5 * q, (y - h - roof * .42) * q + qy), (qx + w * .74 * q, (y - h + 5) * q + qy), (qx + w * .4 * q, (y - h + 1) * q + qy), (qx - w * .4 * q, (y - h + 1) * q + qy)])
    k.glow(k.fall(qx, qy - 40 * q, 90 * q) ** 1.5, '#ff9a48', .6); wall_glow = np.zeros((H, W), np.float32)
    for y, w, h, rf in ((0, 118, 50, 30), (-76, 84, 34, 26), (-134, 56, 26, 34)):
        wa, ro = tier(y, w, h, rf); bars = ss(.25, .5, np.abs(np.mod((k.x - qx) / (w * .12 * q), 1) - .5) * 2); wy = (y - h * .5) * q + qy; lamp = np.clip(1.15 - np.hypot((k.x - qx) / (w * .42 * q), (k.y - wy) / (h * .8 * q)), 0, 1); k.put(wa, hexc('#2a1218') * np.ones(3, np.float32), ramp(lamp * (.25 + .75 * bars), ['#1a0804', '#a83a10', '#ffa03e', '#fff0b8'])); wall_glow = np.maximum(wall_glow, wa)
        k.solid(ro, k.slope(k.puff(ro, 14 * q), 1.4) + np.array([0, -.2], np.float32), ('#07131f', '#133442', '#58a89c'), [M(c='#b4f5e4', r=900 * s, s=1.2, z=60), dict(F, r=60 * q, s=.7, z=20)]); k.glow(k.rim(ro, 0, 1, 3 * q, sd + 60) * .9, '#ffa24c', .9); k.glow(k.rim(ro, -1, -.6, 2 * q, sd + 61) * .8, '#a8f5e0', .7)
    k.put(k.poly([(qx - 3 * q, qy - 194 * q), (qx, qy - 232 * q), (qx + 3 * q, qy - 194 * q)]), hexc('#0a1c28') * np.ones(3, np.float32)); k.glow(k.blob(qx, qy - 234 * q, 8 * q), '#ffd890', 1.)
    # ---- the tree: back leaves, wood, then front leaves
    lamps = [(cx + a * crx, cy + b * cry) for a, b in ((-.72, .82), (-.46, 1.02), (-.2, .92), (.3, 1.0), (.55, .92), (.8, .8), (.42, 1.22), (-.6, 1.2))]
    heart = (cx - .05 * crx, cy + .35 * cry); CL = [M(c='#c8ffe0', r=560 * s, s=1.35, z=120, lo=.05, hi=.75), dict(x=heart[0], y=heart[1], c='#4fe8c0', r=190 * s, s=.6, z=-20, em=.4)]
    def leaves(count, seed, pal, spread, rad, hollow, em=0.): # hundreds of leaf clumps, each lit from the moon side
        rr = np.random.default_rng(seed); L = []
        while len(L) < count:
            a, b = rr.uniform(-1, 1, 2)
            if a * a + b * b > 1 or (hollow and a * a + b * b < hollow and b > -.1): continue
            lob = 1 + .16 * math.sin(math.atan2(b, a) * 5 + 1.3) ; L.append((cx + a * crx * spread * lob, cy + b * cry * spread * lob * (1 if b < 0 else .82) + .16 * cry * a * a, rad * rr.uniform(.55, 1.25) * s))
        L.sort(key=lambda t: -abs(t[1] - cy + 30) + rr.normal(0, 40)); C = [hexc(c) for c in pal]; B = k.img; E = k.em; mk = np.zeros((H, W), np.float32)
        for x, y, R in L:
            ex, ey = (x - cx) / crx, (y - cy) / cry; tx, ty = mx - x, my - y; dl = math.hypot(tx, ty) + 1; tx, ty = tx / dl, ty / dl; tone = np.clip(.42 + .34 * (ex * tx + ey * ty) - .16 * ey, 0, 1) * (.55 + .6 * (1 / (1 + (dl / (760 * s)) ** 2)))
            nd = int(34 * (R / (30 * s)) ** 1.3) + 10
            for q in sorted(range(nd), key=lambda _: rr.random()):
                a = rr.random() * 6.283; g = R * math.sqrt(rr.random()); px, py = x + math.cos(a) * g * 1.25, y + math.sin(a) * g * .8; f = .5 + .5 * ((px - x) * tx + (py - y) * ty) / R; t = np.clip(tone * .75 + (f - .5) * .62 + rr.normal(0, .07), 0, 1); u = t * (len(C) - 1); i = min(int(u), len(C) - 2); c = C[i] * (1 - u + i) + C[i + 1] * (u - i)
                dab.append((px, py, rr.uniform(3.2, 8.5) * s * (1.25 - .4 * t), rr.uniform(1.8, 3.8) * s, math.degrees(math.atan2(py - y, px - x)) + rr.normal(0, 35), c, max(0, t - .72) * em))
        for px, py, a, b, an, c, e in dab:
            ce = ((int(px * 16), int(py * 16)), (int(a * 16), int(b * 16)), an, 0, 360); cv2.ellipse(B, *ce[:3], 0, 360, tuple(float(v) for v in c), -1, cv2.LINE_AA, 4); cv2.ellipse(E, *ce[:3], 0, 360, tuple(float(v * e) for v in c), -1, cv2.LINE_AA, 4); cv2.ellipse(mk, *ce[:3], 0, 360, 1., -1, cv2.LINE_AA, 4)
        return mk
    k.img = np.ascontiguousarray(k.img.astype(np.float32)); k.em = np.ascontiguousarray(k.em.astype(np.float32)); dab = []
    k.glow(k.blob(cx, cy, crx * 1.15, cry * 1.2, 1.4) * .5, '#2fae9c', .35)
    back = leaves(230, sd + 70, ['#061826', '#0a2c36', '#124a4c', '#1f6e62'], .98, 40, 0)
    wood = []; T = lambda a, b: (cx + a * crx, cy + b * cry); ty = fy - 20 * s
    trunk = [([(fx + 6 * s, fy - 2 * s), (fx - 22 * s, ty - 70 * s), (fx + 10 * s, ty - 150 * s), (fx - 8 * s, cy + .75 * cry), (cx - .06 * crx, cy + .1 * cry)], 62, 20), ([(fx + 6 * s, ty - 110 * s), (fx + 70 * s, cy + .95 * cry), T(.34, .42), T(.62, .05), T(.86, -.05)], 36, 6), ([(fx - 10 * s, ty - 120 * s), (fx - 80 * s, cy + 1.0 * cry), T(-.38, .5), T(-.66, .22), T(-.9, .16)], 38, 6),
             ([T(-.05, .5), T(.08, .05), T(.22, -.4), T(.3, -.75)], 22, 4), ([T(-.1, .35), T(-.22, -.05), T(-.42, -.4), T(-.5, -.66)], 20, 4), ([T(.34, .42), T(.52, .5), T(.74, .44), T(.95, .52)], 15, 3), ([T(-.38, .5), T(-.55, .62), T(-.78, .56), T(-1.0, .66)], 15, 3)]
    for i, (dx, dy, w) in enumerate(((-235, 30, 25), (-150, 48, 30), (-60, 60, 24), (60, 56, 26), (150, 44, 28), (250, 22, 22), (-300, 12, 14), (330, 8, 14))): trunk.append(([(fx + dx * .08 * s, ty - 76 * s), (fx + dx * .30 * s, ty - 22 * s), (fx + dx * .62 * s, ty + (6 + dy * .2) * s), (fx + dx * s, fy + (dy - 10) * s)], w * 1.25, 4))
    wm = np.zeros((H, W), np.float32); wh = np.zeros((H, W), np.float32); along = np.zeros((H, W), np.float32)
    for i, (p, a, b) in enumerate(trunk):
        out, c = limb(k, p, a * s, b * s, sd + 80 + i); m = k.poly(out); hh = k.puff(m, a * s) ; wh = np.where(m > .5, np.maximum(wh, hh), wh); wm = np.maximum(wm, m); wood.append(c)
    wm = k.rough(wm, 3.5 * s, 16 * s, sd + 95); tw = k.noise(15 * s, 4, sd + 96, sx=.55, sy=5, ridge=True); tw = k.remap(tw, np.sin(k.y / (46 * s)) * 16 * s, 0 * k.y); k.solid(wm, k.slope(wh, 1.5) + k.slope(tw * 9, 1.0) * (.25 + .75 * ss(fy - 26 * s, fy - 90 * s, k.y))[..., None], ('#050d18', '#102a38', '#4a8a86'), [M(c='#a8f5e4', r=440 * s, s=1.2, z=60, lo=.2), dict(F, r=130 * s, s=1.1, z=40), dict(x=fx - 20 * s, y=fy - 150 * s, c='#3fe0c0', r=70 * s, s=.8, z=40, em=.35)], val=.5 + (tw - .5) * .5); k.glow(k.rim(wm, -1, -.35, 4 * s, sd + 97) * .95, '#c4ffe8', .85); k.glow(k.rim(wm, 1, .1, 3 * s, sd + 98) * k.fall(qx, qy - 60 * s, 260 * s), '#ffb060', 1.)
    mo = k.rough(k.poly([(fx - 118 * s, fy + 20 * s), (fx - 84 * s, fy - 6 * s), (fx - 30 * s, fy - 24 * s), (fx + 34 * s, fy - 26 * s), (fx + 92 * s, fy - 8 * s), (fx + 126 * s, fy + 18 * s), (fx + 40 * s, fy + 32 * s), (fx - 50 * s, fy + 32 * s)]), 7 * s, 22 * s, sd + 87); n, c, v = k.facets(20 * s, sd + 88, 1.4, .7, tilt=.8); k.solid(mo, n * .7 + np.array([-.2, -.4], np.float32), ('#06131f', '#14403e', '#5aa884'), [M(c='#a8f5d0', r=520 * s, s=1.1, z=90)], crack=c, val=v); isl = np.maximum(isl, mo); keepmo = mo
    # a slow light living in the wood
    vein = wm * ss(.80, .93, k.remap(k.noise(44 * s, 3, sd + 99, sx=.7, sy=3.4, ridge=True), np.sin(k.y / (60 * s)) * 20 * s, 0 * k.x)) * k.fall(fx, fy - 150 * s, 95 * s, 170 * s); k.glow(vein, '#8dffd8', 1.1); k.glow(cv2.GaussianBlur(vein, (0, 0), 10 * s) * 1.6, '#30d8b0', .8)
    dab = []; front = leaves(250, sd + 71, ['#0a2430', '#12474a', '#23796a', '#58b98a', '#b4f0b4', '#f4ffd8'], 1.0, 34, .34, em=1.0)
    # hanging vines and lanterns
    for i in range(46):
        x = cx + r.uniform(-.98, .98) * crx; y = cy + cry * (.62 + .3 * r.random()) * (1 - .25 * abs(x - cx) / crx); L = r.uniform(24, 105) * s; m = np.zeros((H, W), np.uint8)
        for j in range(int(L / (6 * s))): cv2.ellipse(m, (int((x + math.sin(j * .4 + i) * 3 * s) * 16), int((y + j * 6 * s) * 16)), (int(3.4 * s * 16 * (1 - j * 6 * s / L * .6)), int(4.6 * s * 16)), r.normal(0, 25), 0, 360, 255, -1, cv2.LINE_AA, 4)
        k.put(m.astype(np.float32) / 255 * .9, mix(hexc('#0b2c34'), hexc('#3f9a80'), r.random() * ss(cx + crx * .6, cx - crx, np.float32(x))) * np.ones(3, np.float32))
    for i, (x, y) in enumerate(lamps):
        y += 26 * s * math.sin(i * 2.1); m = np.zeros((H, W), np.uint8); cv2.line(m, (int(x), int(y - 46 * s)), (int(x), int(y)), 120, 1, cv2.LINE_AA); k.put(m.astype(np.float32) / 255, hexc('#0a1c26') * np.ones(3, np.float32)); R = 9.5 * s; b = np.clip(1.3 - np.hypot((k.x - x) / R, (k.y - y) / (R * 1.25)), 0, 1); k.put(ss(.28, .42, b), hexc('#8a2f14') * np.ones(3, np.float32), ramp(b, ['#c04a10', '#ff9a34', '#fff2be'])); k.glow(k.fall(x, y, 26 * s) ** 1.5, '#ff9c42', .75)
    # ---- moonlight through the leaves
    an = np.arctan2(k.y - my, k.x - mx); rb = r.random(72); rb = sum(np.roll(rb, q) * w for q, w in ((-1, .25), (0, .5), (1, .25))); ray = np.interp(an, np.linspace(-np.pi, np.pi, 73), np.append(rb, rb[0])); k.glow(ss(.45, .85, ray) * ss(mr * 1.1, mr * 2.4, d) * k.fall(mx, my, 480 * s) * ss(-20, 120, k.y - my) * .55, '#9ff0dc', .7)
    # ---- still water: everything above, turned over and drawn out by ripples
    yy = np.clip(k.y - hor - 18 * s, 0, None); dep = yy / (H - hor); rp = (k.noise(60 * s, 4, sd + 101, sx=2.2, sy=.22) - .5) * (10 + 90 * dep) * s; rq = (k.noise(26 * s, 3, sd + 102, sx=3, sy=.3) - .5) * (4 + 34 * dep) * s
    src = 2 * (hor + 18 * s) - k.y; up = lambda a: cv2.remap(cv2.GaussianBlur(a, (0, 0), 1.6), (k.x + rp * .55).astype(np.float32), np.clip(hor + 18 * s - yy * .92 + rq * 1.3 + rp * .5, 0, H - 1).astype(np.float32), cv2.INTER_LINEAR)
    lake = ss(0, 5 * s, k.y - hor - 18 * s - (k.noise(40 * s, 3, sd + 103) - .5) * 8 * s) * (1 - isl * ss(hor + 48 * s, hor + 30 * s, k.y)) * (1 - np.maximum(wm, keepmo))
    ri, re = up(k.img), up(k.em); deep = ramp(dep, ['#1c5a68', '#0f3a50', '#071e34', '#040e1e']); wat = mix(ri * hexc('#8fd0d4'), deep, .28 + .42 * dep); k.put(lake, wat, re * (.72 - .25 * dep)[..., None])
    path = lake * np.exp(-((k.x - mx) / ((60 + 260 * dep) * s)) ** 2) * ss(.52, .72, k.noise(15 * s, 3, sd + 104, sx=4.5, sy=.35)); k.glow(path, '#d8fff0', .75 ); gl = lake * ss(.66, .80, k.noise(20 * s, 3, sd + 105, sx=5, sy=.28)) * (.25 + .5 * near + .4 * k.fall(qx, qy + 80 * s, 200 * s, 150 * s)); k.glow(gl, '#8fe6dc', .42)
    k.haze(np.exp(-((k.y - hor - 24 * s) / (17 * s)) ** 2) * ss(.35, .75, k.noise(210 * s, 4, sd + 106, sy=.2)) * .6, '#a4e2d8', .2)
    # ---- stepping stones, lilies, the near bank
    def pad(x, y, R, fl):
        m = k.poly([(x + math.cos(t) * R * (1 if .25 < t < 6.0 else .1), y + math.sin(t) * R * .30) for t in np.linspace(0, 6.283, 26)]); k.img *= (1 - .45 * np.roll(m, int(5 * s), 0) * lake)[..., None]; sh2 = np.clip(.5 - (k.x - x) / R * .28 - (k.y - y) / R * .9, 0, 1); k.put(m, ramp(sh2, ['#0a2a34', '#1a5a54', '#4c9f7c', '#a6e0ac'])); k.glow(k.rim(m, -.4, -1, 1.8 * s, sd + 110), '#d0ffe4', .5)
        if fl:
            for ring, (cnt, Rr, up2) in enumerate(((9, .62, 0), (7, .44, .12), (5, .26, .2))):
                for j in range(cnt):
                    a = 3.1416 * (j + .5) / cnt; px, py = x + math.cos(a) * R * Rr, y - R * up2 - math.sin(a) * R * Rr * .75; bx, by = x + math.cos(a) * R * .1, y - R * up2 * .4; nx2, ny2 = -(py - by), px - bx; l = math.hypot(nx2, ny2) + .01; w = R * .13; pt = k.poly([(bx, by), ((px + bx) / 2 + nx2 / l * w, (py + by) / 2 + ny2 / l * w), (px, py), ((px + bx) / 2 - nx2 / l * w, (py + by) / 2 - ny2 / l * w)]); f = np.clip(.55 - .4 * math.cos(a) * -1 * .6 + (by - k.y) / R * .7, 0, 1); k.put(pt, ramp(f * (.65 + .15 * ring), ['#5a3f78', '#b87ab4', '#f6c4d8', '#fff6f0']), ramp(f, ['#000000', '#1a0a18', '#5a3044', '#a08078']) * .55)
            k.glow(k.fall(x, y - R * .2, R * .5) ** 2, '#ffd8a0', .55)
    if shape == 'wide': pads = [(700, 664, 40, 1), (780, 690, 30, 0), (610, 640, 24, 0), (1000, 735, 46, 0), (860, 770, 58, 1), (560, 742, 52, 0), (1490, 700, 40, 1), (1585, 672, 28, 0), (1420, 760, 54, 0), (1660, 790, 66, 1), (1560, 850, 60, 0), (450, 830, 74, 1), (1180, 700, 26, 0)]
    else: pads = [(250, 960, 32, 1), (330, 1000, 26, 0), (640, 985, 34, 0), (720, 1050, 46, 1), (170, 1090, 52, 0), (300, 1170, 62, 1), (560, 1140, 44, 0), (650, 1240, 66, 0), (460, 1060, 30, 0)]
    for p in pads: pad(p[0], p[1], p[2] * s, p[3])
    def bank(pts, seed): # near stones and moss, almost black
        m = k.rough(k.poly(pts), 9 * s, 40 * s, seed); n, c, v = k.facets(66 * s, seed + 1, 1.2, .8, tilt=1.); n2, _, _ = k.facets(22 * s, seed + 2, 1.2, .8, tilt=.7); k.solid(m, n * .8 + n2 * .4 + np.array([0, -.15], np.float32), ('#040b14', '#0e2832', '#3e7f78'), [M(c='#8fe8d4', r=640 * s, s=1.2, z=90, lo=.25)], crack=.35 + .65 * c, val=v); ms = m * ss(.5, .66, k.noise(46 * s, 4, seed + 4)); k.img = mix(k.img, k.img * hexc('#7fd08a') * 1.35 + hexc('#04140c'), ms * .7); k.glow(k.rim(m, mx - np.mean([p[0] for p in pts]), -200, 3.6 * s, seed + 5) * .7, '#a8f5de', .7)
    if shape == 'wide': bank([(-20, 690), (90, 702), (170, 745), (260, 770), (330, 830), (420, 862), (470, 920), (-20, 920)], sd + 120); bank([(2090, 660), (1990, 690), (1930, 735), (1850, 752), (1790, 812), (1720, 850), (1690, 920), (2090, 920)], sd + 130); sh_l = [(120, 752, 1.1), (190, 778, .8), (1925, 758, 1.15), (1850, 790, .85), (1990, 730, .8), (60, 735, .7)]
    else: bank([(-20, 1130), (60, 1150), (120, 1220), (190, 1290), (240, 1410), (-20, 1410)], sd + 120); bank([(920, 1090), (850, 1120), (800, 1190), (720, 1270), (690, 1410), (920, 1410)], sd + 130); sh_l = [(64, 1180, .9), (118, 1246, .75), (838, 1160, .95), (790, 1220, .75)]
    for x, y, q in sh_l: # glowing caps
        for dx, dy, g in ((0, 0, 1), (26, 12, .7), (-24, 14, .6)):
            X, Y, g = x + dx * q * s, y + dy * q * s, g * q * 1.25 * s; k.put(k.poly([(X - 3 * g, Y), (X - 4 * g, Y + 26 * g), (X + 4 * g, Y + 26 * g), (X + 3 * g, Y)]), hexc('#2c6a72') * np.ones(3, np.float32), hexc('#1c5a5a') * np.ones(3, np.float32)); cap = k.poly([(X + math.cos(t) * 19 * g, Y + 3 * g - max(0, math.sin(t)) * 17 * g - min(0, math.sin(t)) * 3 * g) for t in np.linspace(0, 6.283, 30)]); k.put(cap, hexc('#0f5a66') * np.ones(3, np.float32), ramp(np.clip(.95 - (k.y - Y + 14 * g) / (26 * g), 0, 1), ['#0e6a70', '#2cb8ac', '#b8f5e4']) * .8); k.glow(k.fall(X, Y, 28 * g) ** 1.8, '#24c0ac', .38)
    # ---- dark branches over our own head
    dab = []; rr = np.random.default_rng(sd + 140); cor = [(0, 0, 300, 120), (W, 0, 260, 130)] if shape == 'wide' else [(0, 0, 200, 150), (W, 0, 200, 170)]
    for X0, Y0, wx, wy in cor:
        for i in range(1500): a, b = rr.random() ** 1.5, rr.random() ** 1.6; px = X0 + (1 if X0 == 0 else -1) * a * wx * s * 1.25; py = (1 - a * .85) * b * wy * s * 1.7 - 6; t = rr.random(); cv2.ellipse(k.img, (int(px * 16), int(py * 16)), (int(rr.uniform(7, 15) * s * 16), int(rr.uniform(3, 6) * s * 16)), rr.normal(55 if X0 == 0 else 125, 32), 0, 360, tuple(float(v) for v in mix(hexc('#040c14'), hexc('#1d5250'), max(0, t - .55) * 1.6)), -1, cv2.LINE_AA, 4); cv2.ellipse(k.em, (int(px * 16), int(py * 16)), (int(9 * s * 16), int(4 * s * 16)), 0, 0, 360, (0., 0., 0.), -1, cv2.LINE_AA, 4)
    # ---- small living lights
    e = np.zeros((H, W), np.float32)
    for i in range(120): a = r.random() * 6.283; g = r.random() ** .6; cv2.circle(e, (int((cx + math.cos(a) * g * crx * 1.35) * 8), int((cy + 60 * s + math.sin(a) * g * cry * 1.9) * 8)), int(r.uniform(5, 16) * s), float(r.uniform(.4, 1)), -1, cv2.LINE_AA, 3)
    k.glow(e, '#e8ffd0', 1.); k.glow(cv2.GaussianBlur(e, (0, 0), 5 * s) * 3, '#8dffc8', .8)
    k.detail = np.clip(cv2.GaussianBlur(np.maximum.reduce([wm, front * .8, wall_glow, disc * .5]), (0, 0), 8) + .3 * ss(hor + 160 * s, hor, k.y), 0, 1)
    vig = 1 - .36 * ss(.55, 1.15, np.hypot((k.x - W * .55) / (W * .62), (k.y - H * .42) / (H * .75))); k.img *= vig[..., None]; k.em *= (vig ** .5)[..., None]
    S = np.clip(np.maximum(front, back) * k.fall(*heart, 380 * s, 230 * s) * .6 + ss(mr * 4, mr, d) ** 2 * .3, 0, 1)[..., None] * hexc('#7dffcc') + np.clip(cv2.GaussianBlur(k.em.max(-1), (0, 0), 12 * s) * .5, 0, 1)[..., None] * hexc('#a8ffe0')
    wander = np.where(lake > .5, 0 * k.x, np.arctan2(k.y - my, k.x - mx) + 1.57)
    return k, np.clip(S, 0, .8), wander
