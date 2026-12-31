"""Chaos: a black ship thrown up a mountain of water, over docks that should have fallen years ago."""
from parts import *
from scipy.interpolate import CubicSpline
LAY = dict(wide=dict(w=2070, h=900, s=1.0, hor=560, eye=(1130, 96), ship=(1300, 388), q=1.18, a=-.27, seed=2), tall=dict(w=900, h=1395, s=1.1, hor=860, eye=(430, 210), ship=(560, 640), q=1.22, a=-.25, seed=3))
def scene(shape):
    P = LAY[shape]; W, H, s, hor, q = P['w'], P['h'], P['s'], P['hor'], P['q']; ex, ey = P['eye']; shx, shy = P['ship']; wide = shape == 'wide'; k = Kit(W, H, P['seed']); sd = 11000 + P['seed'] * 100; rr = np.random.default_rng(sd); near = k.fall(ex, ey, 480 * s, 300 * s)
    B1 = ((ex + 40 * s, ey - 20 * s), (shx - 250 * s, hor - 20 * s)); lx, ly = shx - 190 * s, shy - 60 * s; LT = lambda **a: dict(x=lx, y=ly, c='#e8a0ff', **a)
    # ---- the storm, wound around its eye
    k.img[:] = ramp(np.clip(k.y / hor, 0, 1) * .5 + .1 + near * .2, ['#070614', '#160f34', '#34205e', '#6a3c8c', '#b070b8'])
    X, Y, r, a = rot(k, ex, ey, -1.5, .42, 130 * s); T = lambda im: cv2.remap(im, X, Y, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT); n1 = T(k.noise(230 * s, 6, sd + 1, gain=.58)); n2 = T(k.noise(80 * s, 5, sd + 2, sx=1.8)); hgt = n1 * .7 + n2 * .3
    g = cv2.GaussianBlur(hgt, (0, 0), 3); dx, dy = ex - k.x, ey - k.y; l = np.sqrt(dx * dx + dy * dy) + 1; lit = np.clip(.45 + (hgt - k.remap(g, dx / l * 22 * s, dy / l * 22 * s)) * 4.2, 0, 1) * (.30 + .85 * near); k.img = mix(k.img, ramp(lit, ['#080616', '#1c1340', '#4a2a78', '#a05cb4', '#ffc8ec']), ss(.30, .52, hgt) * .95)
    k.glow(k.fall(ex, ey, 74 * s, 34 * s) ** 1.3, '#d890ff', .85); k.glow(ss(.6, .95, lit) * near, '#ff9ae0', .45); k.glow(k.fall(lx, ly, 230 * s, 200 * s) ** 1.5, '#a050d8', .5)
    bolt(k, *B1, sd + 3, 3, '#fff4ff', '#c868ff', s, .10, 8)
    for b in ([((420, 0), (300, hor - 70), 5), ((1760, 40), (1850, hor - 120), 6)] if wide else [((150, 90), (90, hor - 90), 5)]): bolt(k, b[0], b[1], sd + b[2], 2, '#ffe8ff', '#8a50e8', s, .12, 5, .55)
    # ---- the sea: ridge behind ridge
    def curve(pts, amp, seed):
        p = np.array(pts, float); x = np.arange(W, dtype=float); y = CubicSpline(p[:, 0], p[:, 1])(x); q2 = np.random.default_rng(seed)
        for o in range(4): g = q2.random(int(W / (90 * s) * 2 ** o) + 6) - .5; y += np.interp(x / (90 * s) * 2 ** o, np.arange(len(g)), g) * amp * s / 1.6 ** o
        return cv2.GaussianBlur(y.astype(np.float32)[None], (0, 0), 2)[0]
    def sea(yc, pal, seed, foam, hz=0., glowx=None, deep=230.): # yc: height of the crest at every x
        Yc = np.broadcast_to(yc, (H, W)); dep = k.y - Yc; m = np.clip(dep + .5, 0, 1); sl = np.broadcast_to(cv2.GaussianBlur(np.gradient(yc).astype(np.float32)[None], (0, 0), 34 * s)[0], (H, W)); d1 = np.clip(dep / (deep * s), 0, 1); sh = lambda im: k.remap(im, dep * sl * .4, -Yc + hor)
        st = sh(k.noise(34 * s, 5, seed, sx=3.6, sy=.55)); big = sh(k.noise(150 * s, 4, seed + 1, sx=2, sy=.6)); glx = lx if glowx is None else glowx; ne = 1 / (1 + ((k.x - glx) / (430 * s)) ** 2); tone = np.clip(.52 * np.exp(-d1 * 3.2) * (.4 + .9 * ne) + (st - .5) * 1.0 + (big - .5) * .7 + .15 + .12 * ne - sl * .22 - .1 * d1, 0, 1); c = ramp(tone, pal); th = np.exp(-dep / (30 * s)) * ne; k.put(m, c, hexc('#5a3cb0') * th[..., None] * .55 + hexc('#ff9ce8') * (ss(.72, .95, tone) * ne * .5)[..., None])
        fr = sh(k.noise(22 * s, 5, seed + 2, sx=1.9, sy=.8, ridge=True)); br = k.noise(14 * s, 4, seed + 3); f = np.clip(ss(.36, .62, br + .55 * np.exp(-dep / (11 * s))) * np.exp(-dep / (20 * s)) * 1.5 + ss(.70, .82, fr) * np.exp(-dep / (95 * s)) * 1.1, 0, 1) * foam * m; k.put(f * .9, ramp(.45 + .5 * ne + (br - .5) * .5, ['#2a2a5c', '#6c74b4', '#c8c4ec', '#fff0ff'])); k.glow(k.rim(m, 0, -1, 2.4 * s, seed + 4) * ne * foam, '#ffd0ff', .6)
        if hz: k.haze(m * hz * np.exp(-dep / (60 * s)), '#6a4a9c', .05)
        return m
    if wide:
        c1 = [(0, 540), (300, 566), (620, 540), (900, 560), (1200, 520), (1600, 552), (2070, 530)]; c2 = [(0, 610), (260, 590), (560, 616), (820, 588), (1010, 520), (1180, 452), (1330, 430), (1480, 392), (1600, 420), (1760, 520), (2070, 590)]; c3 = [(0, 650), (300, 668), (640, 660), (900, 630), (1100, 546), (1260, 482), (1400, 486), (1540, 560), (1760, 640), (2070, 650)]; c4 = [(0, 760), (300, 730), (640, 748), (980, 716), (1240, 662), (1460, 690), (1760, 742), (2070, 720)]; c5 = [(0, 846), (420, 822), (820, 850), (1240, 800), (1620, 838), (2070, 820)]
    else:
        c1 = [(0, 836), (300, 856), (600, 830), (900, 846)]; c2 = [(0, 910), (180, 880), (360, 780), (540, 700), (660, 650), (760, 690), (900, 800)]; c3 = [(0, 960), (200, 940), (400, 830), (560, 752), (700, 780), (900, 900)]; c4 = [(0, 1080), (240, 1040), (500, 980), (720, 1010), (900, 1060)]; c5 = [(0, 1220), (300, 1180), (620, 1140), (900, 1200)]
    SEA = ['#080a22', '#161c4c', '#2f3f86', '#5f78bc', '#cfd4ff']; sea(curve(c1, 16, sd + 10), ['#0c0c28', '#231f58', '#4a3f8c', '#8a78bc', '#f0d0f0'], sd + 11, .55, .5); sea(curve(c2, 14, sd + 20), SEA, sd + 21, .8)
    # ---- the ship. u runs from stern to bow, v upward is negative
    A = P['a']; ca, sa = math.cos(A), math.sin(A); F = lambda u, v: (shx + (u * ca - v * sa) * q, shy + (u * sa + v * ca) * q); U = ((k.x - shx) * ca + (k.y - shy) * sa) / q; V = (-(k.x - shx) * sa + (k.y - shy) * ca) / q; SL = [LT(r=300 * s, s=1.45, z=36, lo=.02), dict(x=ex, y=ey, c='#b48cff', r=430 * s, s=.8, z=60), dict(x=shx + 500 * s, y=shy + 200 * s, c='#4c8cd8', r=460 * s, s=.55, z=120)]; WD = ('#0a0716', '#2c1c38', '#a86c8c')
    def line(p0, p1, w, col='#120b20', sag=0.):
        t = np.linspace(0, 1, 24); m = np.zeros((H, W), np.uint8); a, b = F(*p0), F(*p1); cv2.polylines(m, [np.int32(np.stack([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t + sag * 4 * t * (1 - t)], 1) * 16)], False, 255, max(1, int(round(w * q))), cv2.LINE_AA, 4); m = m.astype(np.float32) / 255; k.put(m * (1 if w > 1.2 else .7), hexc(col) * np.ones(3, np.float32)); return m
    masts = [(-92, 236, 5), (2, 300, 7), (92, 232, 5)]; ropes = [((-92, -236), (-176, -70)), ((-92, -236), (2, -200)), ((2, -300), (-92, -170)), ((2, -300), (92, -180)), ((92, -232), (196, -78)), ((92, -160), (222, -88)), ((2, -300), (-60, -40)), ((2, -300), (56, -34)), ((92, -232), (120, -46)), ((-92, -236), (-120, -70))]
    for a, b in ropes: line(a, b, 1., sag=6)
    for u, h, w in masts: m = line((u, -20), (u + 4, -h), w); k.glow(k.rim(m, lx - shx, .1, 1.6 * q, sd + 30) * .9, '#ffc4f4', .9)
    torn = k.noise(20 * q, 5, sd + 31); wv = k.noise(40 * q, 3, sd + 32)
    def sail(u, vt, vb, wt, wb, belly, seed, tear=.45):
        t = np.linspace(0, 1, 16); L = [F(u - wt + belly * .25 * math.sin(3.14 * i) - (wb - wt) * i, vt + (vb - vt) * i) for i in t]; Bm = [F(u - wb + 2 * wb * i, vb - belly * .75 * math.sin(3.14 * i)) for i in t]; Rr = [F(u + wt + belly * .55 * math.sin(3.14 * i) + (wb - wt) * i, vt + (vb - vt) * i) for i in t[::-1]]; m = k.poly(L + Bm + Rr); tv = np.clip((V - vt) / (vb - vt), 0, 1); tu = (U - u) / wb; hole = ss(.0, .05, torn - tear * (.25 + .55 * tv ** 2 + .28 * np.abs(tu) ** 3) + .02); m = m * hole
        nn = np.stack([np.clip(tu * 1.25, -1.6, 1.6), (tv - .45) * 1.1], -1).astype(np.float32) + k.slope(k.noise(16 * q, 3, seed, sx=.5, sy=3) * 10, .8); seam = ss(.02, .07, np.abs(np.mod(tu * 2.5, 1) - .5)); k.solid(m, nn, ('#150c28', '#44285c', '#c890c0'), SL, occ=.72 + .28 * seam, val=wv); k.glow(m * k.fall(lx, ly, 170 * s) * (.4 + .6 * wv) * seam, '#d060d8', .55); k.glow(k.rim(m, lx - shx, ly - shy, 3 * q, seed + 1) * .9, '#ffd0fa', .9); y = line((u - wt - 8, vt - 1), (u + wt + 8, vt - 1), 3.6); k.glow(k.rim(y, 0, -1, 1.4 * q, seed + 2) * .7, '#e8a8f0', .8)
    sail(-92, -224, -162, 32, 42, 22, sd + 40, .42); sail(-92, -156, -78, 44, 54, 26, sd + 42, .52); sail(92, -220, -158, 32, 42, 22, sd + 44, .50); sail(92, -152, -72, 44, 54, 28, sd + 46, .44); sail(2, -288, -226, 34, 44, 22, sd + 48, .40); sail(2, -220, -146, 50, 60, 28, sd + 50, .46); sail(2, -138, -54, 62, 70, 32, sd + 52, .55)
    jib = k.poly([F(100, -214), F(206, -84), F(112, -66)]) * ss(.0, .05, torn - .2); k.solid(jib, np.stack([.5 + 0 * U, -.2 + 0 * U], -1).astype(np.float32), ('#150c28', '#44285c', '#c890c0'), SL, val=wv); line((150, -48), (232, -92), 4)
    for u, h, _ in masts: fl = k.poly([F(u + 4, -h - 2), F(u - 24, -h - 12 + 5), F(u - 46, -h - 2), F(u - 24, -h + 4), F(u + 4, -h + 9)]); k.put(fl, hexc('#7a1c4c') * np.ones(3, np.float32), hexc('#3a0a24') * np.ones(3, np.float32))
    hp = smooth([(-168, 6), (-184, -44), (-188, -84), (-150, -80), (-112, -74), (-104, -40), (-40, -28), (40, -26), (96, -34), (112, -52), (168, -62), (202, -74), (182, -34), (150, 8), (110, 40), (0, 54), (-110, 48)], 120, True); hull = k.poly([F(*p) for p in hp]); pl = np.mod((V + U * U * .0006) / 9, 1); pn = np.where(pl < .22, -1.1, .25); gr = k.noise(12 * q, 4, sd + 54, sx=4, sy=.6); k.solid(hull, k.slope(k.puff(hull, 40 * q), .8) + np.stack([0 * pn, pn], -1).astype(np.float32) * .8, WD, SL, crack=.5 + .5 * ss(.0, .10, np.abs(pl - .02)), val=gr); k.glow(k.rim(hull, -.4, -1, 2.8 * q, sd + 55) * .9, '#ffc8f4', .9)
    for v0, v1, col in ((-84, -76, 0), (-46, -40, 0)): b = hull * ss(1, 0, np.abs(V - (v0 + v1) / 2 - U * 0) - 3) * (U < -100); k.solid(b, np.stack([0 * V, -.8 + 0 * V], -1).astype(np.float32), ('#1c0f1a', '#6a3c3c', '#f0b070'), SL)
    w = np.zeros((H, W), np.uint8)
    for u in (-172, -156, -140, -124): 
        for v in (-62, -28): cv2.fillPoly(w, [np.int32(np.array([F(u - 5, v - 7), F(u + 4, v - 7), F(u + 4, v + 6), F(u - 5, v + 6)]) * 16)], 255, cv2.LINE_AA, 4)
    for u in range(-84, 120, 34): cv2.circle(w, tuple(int(c * 16) for c in F(u, 2)), int(4 * q * 16), 170, -1, cv2.LINE_AA, 4)
    w = w.astype(np.float32) / 255 * hull; k.glow(w, '#ffc46a', 1.1); k.glow(cv2.GaussianBlur(w, (0, 0), 6 * q) * 2.2, '#ff7c34', .8)
    for p in ((-192, -100), (30, -46)): X0, Y0 = F(*p); k.glow(k.fall(X0, Y0, 11 * q) ** 1.5, '#ffd890', 1.); k.glow(k.fall(X0, Y0, 34 * q) ** 1.6, '#ff8c3c', .6)
    # ---- water around it and nearer to us
    m3 = sea(curve(c3, 13, sd + 60), SEA, sd + 61, .8); sp = np.zeros((H, W), np.float32)
    for i in range(900): u = rr.normal(150, 60) if i % 3 else rr.uniform(-190, 190); X0, Y0 = F(u, 36 + abs(rr.normal(0, 1)) * -34 * (1.6 if i % 3 else .6)); z = rr.uniform(.6, 3.2) * q * rr.random() ** .5; cv2.circle(sp, (int(X0 * 8), int(Y0 * 8)), max(3, int(z * 8)), float(rr.uniform(.3, .95)), -1, cv2.LINE_AA, 3)
    k.put(sp * .8, hexc('#dcd0f8') * np.ones(3, np.float32), hexc('#5a4088') * np.ones(3, np.float32)); k.haze(cv2.GaussianBlur(sp, (0, 0), 14 * q) * 1.1, '#b8a8e8', .15); sea(curve(c4, 13, sd + 70), ['#070920', '#131946', '#28387c', '#5870b4', '#c8ccf8'], sd + 71, .55, deep=260); sea(curve(c5, 12, sd + 80), ['#050618', '#0e1236', '#1e2a62', '#4a5e9c', '#b4b8ec'], sd + 81, .38, deep=260)
    # ---- the docks: huts stacked on huts, all of them leaning
    DL = [LT(r=900 * s, s=1.1, z=70, lo=.12), dict(x=ex, y=ey - 200 * s, c='#7c60d8', r=800 * s, s=.6, z=200)]
    def hut(x, y, w, h, ln, seed, roof=1., lamp=True): # y is the floor
        q2 = np.random.default_rng(seed); top = [(x - w / 2 + ln * h, y - h), (x + w / 2 + ln * h, y - h * q2.uniform(.92, 1.05))]; bd = k.rough(k.poly([(x - w / 2, y), *top, (x + w / 2, y)]), 3 * s, 20 * s, seed); pk = np.mod((k.x - ln * (y - k.y)) / (8.5 * s) + q2.random(), 1); pv = np.mod(np.sin(np.floor((k.x - ln * (y - k.y)) / (8.5 * s)) * 12.9 + seed) * 4375.5, 1).astype(np.float32); f = np.sign(lx - x) * .45; k.solid(bd, np.stack([f + (pv - .5) * .7, 0 * pv], -1).astype(np.float32) + k.slope(k.noise(14 * s, 4, seed, sx=.6, sy=3) * 7, .8), ('#070512', '#1e152c', '#8a5a80'), DL, crack=.4 + .6 * ss(.0, .10, np.abs(pk - .04)), val=pv)
        rx, ry, rh = x + ln * h, y - h, h * .55 * roof; rf = k.rough(k.poly([(rx - w * .68, ry + 7 * s), (rx - w * .10 + ln * rh * 2, ry - rh), (rx + w * .16 + ln * rh * 2, ry - rh * .95), (rx + w * .70, ry + 5 * s)]), 3.5 * s, 16 * s, seed + 1); t = np.mod((k.y - ry) / (7.5 * s) + k.noise(30 * s, 2, seed + 2) * .8, 1); k.solid(rf, np.stack([np.where(k.x < rx, -.6, .6) + 0 * t, np.where(t < .3, -.9, .1)], -1).astype(np.float32), ('#070714', '#1c1a3a', '#8078b8'), DL, crack=.45 + .55 * ss(0, .16, t), val=k.noise(12 * s, 3, seed + 3)); k.glow(k.rim(rf, lx - x, ly - y - 200, 3 * s, seed + 4) * .8, '#e8b0ff', .85)
        m = np.zeros((H, W), np.uint8)
        for i in range(max(1, int(w / (34 * s)))):
            if q2.random() < .8: wx = x + ln * h * .5 + (q2.uniform(-.34, .34)) * w; rect(k, wx, y - h * q2.uniform(.4, .62), q2.uniform(9, 14) * s, q2.uniform(12, 19) * s, m)
        g = m.astype(np.float32) / 255 * bd; c = ('#ffc060', '#ff8a2c') if q2.random() < .7 else ('#ff9ae0', '#e03ca8'); cb = ss(.06, .16, np.abs(np.mod(k.x / (6 * s), 1) - .5)); k.glow(g * (.6 + .4 * cb), c[0], 1.05); k.glow(cv2.GaussianBlur(g, (0, 0), 9 * s) * 2.1, c[1], .75)
    def pier(x0, x1, y, seed, dep=170): # planks on crooked legs
        q2 = np.random.default_rng(seed); lg = []
        for x in np.arange(x0 + 14 * s, x1, 58 * s): x += q2.normal(0, 8 * s); l = q2.normal(0, .06) * dep * s; w = q2.uniform(5, 8) * s; lg.append(np.array([(x - w, y), (x + w, y), (x + w + l, y + dep * s), (x - w + l, y + dep * s)])); 
        for a, b in zip(lg[:-1], lg[1:]): 
            if q2.random() < .7: lg.append(np.array([(a[0][0], y + 16 * s), (a[0][0] + 5 * s, y + 12 * s), (b[2][0], y + dep * .6 * s), (b[2][0] - 5 * s, y + dep * .6 * s + 4 * s)]))
        m = k.rough(np.clip(sum(k.poly(p) for p in lg), 0, 1), 2 * s, 18 * s, seed); k.solid(m, k.slope(k.puff(m, 7 * s), 1.3), ('#060410', '#1a1228', '#7c5478'), DL); k.glow(k.rim(m, lx - (x0 + x1) / 2, .1, 2.2 * s, seed + 1) * .7, '#d49cf0', .7); d = k.rough(k.poly([(x0, y - 7 * s), (x1, y - 5 * s), (x1 + 4 * s, y + 9 * s), (x0, y + 10 * s)]), 2 * s, 16 * s, seed + 2); pk = np.mod(k.x / (15 * s), 1); k.solid(d, np.stack([0 * pk, -.8 + 0 * pk], -1).astype(np.float32), ('#070512', '#251a34', '#a06c94'), DL, crack=.4 + .6 * ss(0, .1, np.abs(pk - .05))); k.glow(k.rim(d, 0, -1, 2 * s, seed + 3) * .7, '#e0a8f4', .8)
    lam = []
    if wide:
        for a in ((-30, 330, 640), (-30, 236, 510)): pier(a[0], a[1], a[2], sd + 90 + a[1], 230 if a[2] > 600 else 140)
        for i, a in enumerate(((60, 506, 104, 92, .05), (176, 508, 92, 70, -.07), (78, 398, 84, 74, -.09), (46, 634, 120, 96, -.03), (172, 636, 104, 78, .06), (276, 634, 84, 60, -.05))): hut(a[0], a[1], a[2], a[3], a[4], sd + 200 + 9 * i)
        pier(1722, 2100, 650, sd + 95, 230); pier(1838, 2100, 500, sd + 96, 160)
        for i, a in enumerate(((1902, 496, 96, 78, .08), (2012, 497, 110, 100, -.05), (1994, 380, 82, 70, .10), (1800, 645, 92, 70, .06), (1914, 645, 112, 92, -.04), (2030, 645, 110, 80, .04))): hut(a[0], a[1], a[2], a[3], a[4], sd + 260 + 9 * i)
        ln = [((236, 452), (330, 560)), ((40, 330), (236, 430)), ((1838, 440), (1730, 580)), ((2060, 320), (1850, 420))]
    else:
        pier(-20, 236, 1090, sd + 90, 230); pier(-20, 150, 950, sd + 91, 150)
        for i, a in enumerate(((44, 946, 96, 84, .06), (30, 836, 78, 66, -.08), (56, 1086, 112, 92, -.04), (170, 1086, 96, 70, .06))): hut(a[0], a[1], a[2] * s, a[3] * s, a[4], sd + 200 + 9 * i)
        pier(690, 930, 1060, sd + 95, 230); pier(776, 930, 910, sd + 96, 160)
        for i, a in enumerate(((846, 906, 96, 82, -.05), (872, 792, 74, 66, .08), (760, 1056, 92, 70, .05), (866, 1056, 110, 90, -.04))): hut(a[0], a[1], a[2] * s, a[3] * s, a[4], sd + 260 + 9 * i)
        ln = [((150, 880), (240, 1000)), ((776, 860), (690, 970))]
    for a, b in ln: # lamps on sagging ropes
        t = np.linspace(0, 1, 30); X0, Y0 = a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t + 30 * s * 4 * t * (1 - t); m = np.zeros((H, W), np.uint8); cv2.polylines(m, [np.int32(np.stack([X0, Y0], 1) * 16)], False, 200, 1, cv2.LINE_AA, 4); k.put(m.astype(np.float32) / 255, hexc('#100a1c') * np.ones(3, np.float32))
        for j in range(3, 30, 6): x, y = X0[j], Y0[j] + 8 * s; c = ('#ffd890', '#ff8c34') if (j // 6) % 2 else ('#ffb0ec', '#e048b8'); k.glow(k.fall(x, y, 7 * s) ** 1.4, c[0], 1.); k.glow(k.fall(x, y, 26 * s) ** 1.6, c[1], .7)
    # ---- rain, driven sideways, and a last flicker in it
    rn = np.zeros((H, W), np.float32)
    for i in range(1500 if wide else 1000): x, y, l = rr.uniform(-60, W + 60), rr.uniform(-20, H), rr.uniform(14, 54) * s; cv2.line(rn, (int(x * 8), int(y * 8)), (int((x - l * .34) * 8), int((y + l) * 8)), float(rr.uniform(.12, .55)), 1, cv2.LINE_AA, 3)
    k.glow(rn * (.35 + .75 * k.fall(lx, ly, 520 * s)), '#c8b4f4', .42)
    k.detail = np.clip(cv2.GaussianBlur(k.poly([F(-200, -310), F(215, -310), F(240, 60), F(-200, 60)]), (0, 0), 20) * 1.15 + .3 * ss(260 * s, 0, k.x) + .3 * ss(W - 300 * s, W, k.x) + .15, 0, 1); vignette(k, shx, .45, .36)
    S = np.clip(k.fall(lx, ly, 340 * s) ** 1.2 * .5 + near * ss(.4, .9, lit) * .7, 0, 1)[..., None] * hexc('#d070ff') + np.clip(cv2.GaussianBlur(k.em.max(-1), (0, 0), 13 * s) * .5, 0, 1)[..., None] * hexc('#ff80e0')
    return k, np.clip(S, 0, .82), np.where(k.y > hor + 60 * s, .1 + 0 * k.x, np.arctan2((k.y - ey) / .42, k.x - ex) + 1.57)
