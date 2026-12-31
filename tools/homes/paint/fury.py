"""Fury: a blade the size of a mountain, driven into a waking volcano and chained there."""
import sys
from brush import *
from scipy.ndimage import map_coordinates

LAY = dict(
    wide=dict(w=2070, h=900, cx=1275, top=52, rim=432, hor=560, s=1.0, tilt=.10, base=1180, seed=4),
    tall=dict(w=900, h=1395, cx=560, top=230, rim=690, hor=850, s=1.12, tilt=.10, base=480, seed=6))

def ridge(k, xs, ys, amp, size, seed, floor): # a mountain line from a few points, broken up like rock
    x = np.arange(-20, k.w + 21, 3.); y = np.interp(x, xs, ys); r = np.random.default_rng(seed)
    for o in range(5):
        g = r.random(int(k.w / size * 2 ** o) + 6) - .5; y = y + np.interp(x / size * 2 ** o, np.arange(len(g)), g) * amp * 2 / 1.75 ** o
    return np.concatenate([np.stack([x, y], 1), [[k.w + 20, floor], [-20, floor]]])

def spires(k, x0, x1, base, hmin, hmax, wid, seed, lean=.1): # basalt teeth
    r = np.random.default_rng(seed); out = []; x = x0
    while x < x1:
        w = wid * r.uniform(.5, 1.3); h = r.uniform(hmin, hmax) * (1 if r.random() < .6 else .55); l = r.normal(0, lean) * h; t = w * r.uniform(.08, .3)
        out.append(np.array([[x - w * .6, base + 60], [x - w * .5, base], [x - w * .34 + l * .5, base - h * .55], [x - t + l, base - h * .96], [x + t * .3 + l, base - h], [x + t + l, base - h * .9], [x + w * .3 + l * .5, base - h * .5], [x + w * .5, base], [x + w * .6, base + 60]]))
        x += w * r.uniform(.5, .95)
    return out

def scene(shape):
    P = LAY[shape]; W, H, cx, s = P['w'], P['h'], P['cx'], P['s']; k = Kit(W, H, P['seed']); sd = P['seed'] * 100; rim, hor = P['rim'], P['hor']; r = k.rng
    core = (cx - 6, rim - 6); K = lambda **a: dict(x=core[0], y=core[1], **a)
    # ---- a storm of ash, lit from underneath by the eruption
    k.img[:] = ramp(np.clip(k.y / hor, 0, 1) * .8 + .08, ['#0b0a1c', '#1d1430', '#3f1a38', '#7c2a34', '#c25634'])
    d, lit = k.clouds(330 * s, sd + 1, core, sy=.5, warp=1.5, step=34); near = k.fall(*core, 470 * s, 330 * s)
    dens = ss(.36, .6, d + near * .10); cl = ramp(lit * (.22 + 1.05 * near) + .02, ['#0d0b1d', '#2a1733', '#6b2434', '#cf4f2c', '#ff9a48', '#ffd98c'])
    k.img = mix(k.img, cl, dens * .95)
    d2, lit2 = k.clouds(150 * s, sd + 9, core, sy=.45, warp=1.3, step=16)
    k.img = mix(k.img, ramp(lit2 * (.18 + 1.15 * near), ['#100c1e', '#331a36', '#8a2f36', '#ee6d31', '#ffc772']), ss(.5, .68, d2) * .7)
    k.glow(k.fall(*core, 190 * s, 210 * s) ** 1.4, '#ff6a24', .62); k.glow(k.fall(core[0], core[1] - 60 * s, 90 * s, 200 * s) ** 2, '#ffc06a', .75)
    # the plume: rolling smoke, bright at the throat
    for i in range(70):
        t = i / 69; a = r.normal(0, 1); px = cx + a * (40 + 190 * t) * s + 150 * t * t * s; py = rim - 10 * s - (rim + 90) * t * .98; R = (30 + 95 * t) * s * r.uniform(.7, 1.2)
        m = k.rough(k.blob(px, py, R, R * .85, .5), 15 * s, 60 * s, sd + 200 + i) ; m = ss(.28, .6, m) * (.7 - .3 * t)
        dx, dy = core[0] - px, core[1] + 40 - py; L = math.hypot(dx, dy) + 1; f = np.clip(((k.x - px) * dx + (k.y - py) * dy) / L / R * .55 + .45, 0, 1) * (1.12 - .95 * t)
        k.put(m, ramp(f, ['#1a1124', '#4a1d30', '#a8372c', '#f07a30', '#ffd07a']), ramp(f, ['#000000', '#000000', '#3a0c04', '#a8420f', '#ffb04e']) * .7)
    # lightning in the ash
    for (x0, y0, x1, y1, q) in ([(1640, 0, 1760, 300, 5)] if shape == 'wide' else [(150, 60, 70, 430, 8)]):
        rr = np.random.default_rng(q); n = 16; t = np.linspace(0, 1, n); X = x0 + (x1 - x0) * t + rr.normal(0, 16, n) * np.sin(t * 3.1); Y = y0 + (y1 - y0) * t; m = np.zeros((H, W), np.uint8)
        cv2.polylines(m, [np.int32(np.stack([X, Y], 1) * 16)], False, 255, 1, cv2.LINE_AA, 4); j = 7; cv2.polylines(m, [np.int32(np.stack([X[j] + (t[:7]) * 190 * np.sign(x1 - x0), Y[j] + t[:7] * 200 + rr.normal(0, 8, 7)], 1) * 16)], False, 170, 1, cv2.LINE_AA, 4)
        m = m.astype(np.float32) / 255; k.glow(cv2.GaussianBlur(m, (0, 0), 30) * 9, '#a85cff', .7); k.glow(cv2.GaussianBlur(m, (0, 0), 1.0) * 1.3, '#ffe2f2', .9)
    # ---- far teeth of rock, sunk in red haze
    for j, (base, h0, h1, wd, c, hz) in enumerate([(hor - 20, 60, 190, 80, '#5b2234', .6), (hor + 6, 70, 230, 110, '#3d1a2e', .42)]):
        m = np.clip(sum(k.poly(p) for p in spires(k, -40, W + 40, base, h0 * s, h1 * s, wd * s, sd + 20 + j)), 0, 1); m = k.rough(m, 7, 40, sd + 30 + j) * ss(200 * s, 420 * s, np.abs(k.x - cx))
        n, cr, v = k.facets(46 * s, sd + 40 + j, .55, 1.7); k.solid(m, n, ('#1a1024', '#351a34', '#a23c28'), [K(c='#ff7a35', r=620 * s, s=1.0, z=60)], crack=cr, val=v); k.haze(m * hz * (.55 + .45 * near), '#93352f' if j == 0 else '#5c2030')
    k.haze(ss(hor - 170, hor, k.y) * ss(hor + 90, hor, k.y) * .5 * (.3 + near), '#d8582f', .25)
    # ---- the volcano
    if shape == 'wide': xs, ys = [-20, 330, 700, 930, 1085, 1165, 1275, 1385, 1470, 1640, 1880, 2090], [660, 640, 590, 520, 440, rim - 2, rim + 22, rim - 12, 436, 520, 600, 640]
    else: xs, ys = [-20, 120, 290, 400, 460, 560, 660, 715, 800, 920], [900, 860, 780, 712, rim + 2, rim + 26, rim - 10, 716, 800, 860]
    body = ridge(k, xs, ys, 11 * s, 90 * s, sd + 50, H + 20); vm = k.rough(k.poly(body), 5, 26, sd + 52)
    rx = (k.x - cx) / np.maximum(60, (k.y - rim + 90)); hgt = k.noise(90 * s, 5, sd + 55, sx=.9, sy=1.9, gain=.4, ridge=True) * 70
    n, cr, v = k.facets(64 * s, sd + 56, .7, 1.5, tilt=1.0); n2, cr2, _ = k.facets(24 * s, sd + 57, .8, 1.4, tilt=.8); nn = n * .8 + n2 * .45 + k.slope(hgt, .34) + np.stack([np.clip(rx, -1.5, 1.5) * .5, 0 * rx - .25], -1)
    lava = [(cx - 60 * s, rim + 90 * s), (cx + 40 * s, rim + 130 * s), (P['base'] + 40, hor + 60 * s)]
    lights = [K(c='#ff7a2a', r=150 * s, s=1.0, z=60, em=.25, lo=.2)] + [dict(x=x, y=y, c='#ff5e1e', r=62 * s, s=.8, z=30, em=.4) for x, y in lava]
    k.solid(vm, nn, ('#0d0916', '#281930', '#8a2f22'), lights, crack=.35 + .65 * cr * (.6 + .4 * cr2), val=v)
    k.glow(k.rim(vm, 0, -1, 4 * s, sd + 58) * k.fall(*core, 330 * s), '#ffa04a', 1.2)
    # rivers of lava: narrow at the throat, wide at our feet
    cen = []
    def river(pts, w0, w1, seed, amp=1.):
        p = np.array(pts, float); t = np.linspace(0, len(p) - 1, 160); i = np.arange(len(p)); from scipy.interpolate import CubicSpline
        X, Y = CubicSpline(i, p[:, 0])(t), CubicSpline(i, p[:, 1])(t); u = t / t[-1]; w = w0 + (w1 - w0) * u ** 1.7; rr = np.random.default_rng(seed); j = np.interp(np.arange(160) / 9, np.arange(20), rr.normal(0, .28, 20)); 
        cen.append((X, Y, w)); return np.concatenate([np.stack([X - w * (1 + j), Y], 1), np.stack([X + w * (1 - j), Y], 1)[::-1]])
    if shape == 'wide':
        rv = [river([(1270, 452), (1244, 486), (1262, 540), (1200, 600), (1236, 680), (1110, 780), (1180, 930)], 9, 150, 1), river([(1330, 446), (1392, 500), (1370, 552), (1450, 604), (1420, 640)], 5, 26, 2), river([(1200, 440), (1120, 492), (1090, 560), (980, 610), (900, 640)], 4, 24, 3)]
    else:
        rv = [river([(552, 714), (524, 756), (560, 830), (470, 910), (520, 1010), (400, 1160), (470, 1420)], 9, 118, 1), river([(612, 706), (668, 770), (650, 830), (740, 890)], 5, 22, 2), river([(496, 702), (430, 770), (400, 840), (300, 890)], 4, 20, 3)]
    # ---- the plain in front: cracked black crust over fire
    gy = np.clip((k.y - hor - 24 * s) / (H - hor), 0, 1); gm = ss(.0, .05, gy) * (.0 + 1.0 * ss(hor + 20 * s, hor + 80 * s, k.y + (k.noise(120 * s, 3, sd + 61) - .5) * 60)); z = 1 / (.12 + gy); U, V = (k.x - W * .5) * z * .012, z * 5.2
    rr = np.random.default_rng(sd + 62); u0, v0 = U.min(), V.min(); cu, cv = np.meshgrid(np.arange(u0 - 1, U.max() + 2, 1.15), np.arange(v0 - 1, V.max() + 2, 1.15)); pt = np.stack([cu + rr.random(cu.shape), cv + rr.random(cu.shape)], -1).reshape(-1, 2)
    wob = k.noise(70 * s, 4, sd + 63) - .5; dd, ii = cKDTree(pt).query(np.stack([U + wob * 1.3, V + wob * .9], -1).reshape(-1, 2), 2, workers=-1); gap = (dd[:, 1] - dd[:, 0]).reshape(H, W).astype(np.float32); ii = ii[:, 0].reshape(H, W); an = rr.random(len(pt)) * 6.283; tl = rr.random(len(pt)) * .75
    pn = np.stack([np.cos(an) * tl, np.sin(an) * tl - .35], -1)[ii].astype(np.float32); n3, _, _ = k.facets(20 * s, sd + 64, 1.6, .7, tilt=.5)
    k.solid(gm, pn + n3 * .5, ('#0a0812', '#1f1526', '#74291f'), [K(c='#ff7a38', r=300 * s, s=.8, z=50)] + [dict(x=P['base'] + dx * s, y=hor + q * s, c='#ff6020', r=130 * s, s=.9, z=46, em=.2) for q, dx in ((70, 20), (190, -20), (320, -60))], crack=ss(0, .18, gap), val=rr.random(len(pt))[ii].astype(np.float32))
    seam = gm * ss(.10, .0, gap) * ss(.45, .7, k.noise(210 * s, 3, sd + 65) + .16 * np.exp(-((k.x - P['base']) / (420 * s)) ** 2)); k.glow(seam, '#ff5a1e', .95); k.glow(cv2.GaussianBlur(seam, (0, 0), 9 * s), '#ff4a16', .5)
    for i, p in enumerate(rv):
        m = k.rough(k.poly(p), 9 * s, 34 * s, sd + 70 + i); f = cv2.GaussianBlur(m, (0, 0), 7 * s); X, Y, w = cen[i]; sel = m > .003; _, ix = cKDTree(np.stack([X, Y], 1)).query(np.stack([k.x[sel], k.y[sel]], 1), workers=-1); ln = np.cumsum(np.hypot(np.diff(X, prepend=X[0]), np.diff(Y, prepend=Y[0])) / (w + 6)); tx, ty = np.gradient(X), np.gradient(Y); nl = np.hypot(tx, ty)
        ox, oy = k.x[sel] - X[ix], k.y[sel] - Y[ix]; ac = (ox * -ty[ix] + oy * tx[ix]) / nl[ix] / w[ix]; al = ln[ix] + (ox * tx[ix] + oy * ty[ix]) / nl[ix] / w[ix]; q = np.zeros((H, W), np.float32); q[sel] = map_coordinates(k.noise(70, 5, sd + 75 + i, ridge=True), [(al * 34 + 60) % (H - 4), np.clip((ac * 1.3 + 3) * 110, 0, W - 2)], order=1); q = cv2.GaussianBlur(q, (0, 0), .8); persp = ss(rim, H, k.y); hot = np.clip(f * (.95 - .34 * persp) - .24 + (q - .62) * (1. + 1.1 * persp), 0, .92)
        k.glow(cv2.GaussianBlur(m, (0, 0), 30 * s) * .85, '#ff4c18', .6); crust = np.maximum(ss(.62, .46, q) * ss(0, .5, persp) * .95, ss(.72, .3, f) * .8) * .9; k.put(m, hexc('#3a0d10') * np.ones(3, np.float32), ramp(hot * (1 - crust * .85), ['#6a0e08', '#d8330c', '#ff7418', '#ffb93e', '#fff2b0']))
    # ---- the blade
    T = P['tilt']; ln = rim + 34 * s - P['top']; o = np.array([cx, rim + 34 * s]); ax = np.array([math.sin(T), -math.cos(T)]); pr = np.array([math.cos(T), math.sin(T)]); pt2 = lambda u, v: o + ax * u * ln + pr * v * s # u along the sword, v across
    A = ((k.x - o[0]) * ax[0] + (k.y - o[1]) * ax[1]) / ln; B = ((k.x - o[0]) * pr[0] + (k.y - o[1]) * pr[1]) / s
    g = .60 # where blade meets guard
    k.haze(k.blob(*pt2(.5, 0), 190 * s, 330 * s, 1.4) * .35, '#ffb066', .7)
    bl = k.poly([pt2(-.12, -58), pt2(.2, -62), pt2(.30, -60), pt2(.325, -72), pt2(.36, -64), pt2(g, -72), pt2(g, 72), pt2(.47, 66), pt2(.45, 52), pt2(.41, 64), pt2(.2, 62), pt2(-.12, 58)])
    bl = bl * ss(rim + 22 * s, rim + 12 * s, k.y); side = np.where(np.abs(B) < 20, 0, np.sign(B)); bn = np.stack([side * .95 * pr[0] + 0 * B, side * .95 * pr[1] - .1], -1).astype(np.float32); wear = k.noise(46 * s, 4, sd + 80, sx=.5, sy=2.); bn += k.slope(wear * 9, .6) + np.stack([ss(44, 52, np.abs(B)) * np.sign(B) * .9, 0 * B], -1).astype(np.float32)
    k.solid(bl, bn, ('#0b0814', '#251a30', '#b8603c'), [K(c='#ff9a4c', r=120 * s, s=1.3, z=50, em=.35), dict(x=cx - 420 * s, y=rim - 160 * s, c='#ff6a34', r=330 * s, s=.75, z=120, lo=.3), dict(x=cx + 500 * s, y=P['top'], c='#7a5cf0', r=360 * s, s=.6, z=110, lo=.3)], val=wear)
    ful = bl * ss(20, 16, np.abs(B)) ; heat = ful * (.30 + .62 * ss(.62, -.02, A)) * (.75 + .45 * k.noise(40 * s, 4, sd + 81, sy=2)); k.put(ful, hexc('#2a0a10') * np.ones(3, np.float32), ramp(np.clip(heat * (1.25 - np.abs(B) / 34), 0, 1), ['#2a0604', '#c4300a', '#ff8a1e', '#ffe08a'])); k.glow(cv2.GaussianBlur(heat, (0, 0), 16 * s), '#ff4c14', .7)
    for u in (.50, .40, .30, .20): # old marks cut in the steel, lit from inside
        c = pt2(u, 0); v = 9; m = k.poly([pt2(u + .035, 0), pt2(u, v), pt2(u - .035, 0), pt2(u, -v)]) - k.poly([pt2(u + .018, 0), pt2(u, v * .45), pt2(u - .018, 0), pt2(u, -v * .45)]); m = np.clip(m, 0, 1); k.glow(m, '#ffd58a', 1.2); k.glow(cv2.GaussianBlur(m, (0, 0), 7 * s), '#ff8a34', 1.)
    for sg, c, w in ((-1, '#ffb070', 5), (1, '#ff8a50', 4)): k.glow(k.rim(bl, sg, .1, w * s, sd + 82) * (.35 + .65 * ss(.6, .1, A)), c, 1.0)
    ft = k.rough(k.poly([(cx - 118 * s, rim + 6 * s), (cx - 70 * s, rim - 6 * s), (cx + 80 * s, rim - 2 * s), (cx + 118 * s, rim + 8 * s), (cx + 60 * s, rim + 36 * s), (cx - 60 * s, rim + 38 * s)]), 9 * s, 26 * s, sd + 83); fq = k.noise(26 * s, 4, sd + 84, sx=1.6, sy=.5); k.put(ft, hexc('#4a0e0c') * np.ones(3, np.float32), ramp(np.clip(fq * 1.5 - .3 + .35 * k.blob(cx, rim + 6 * s, 90 * s, 34 * s), 0, 1), ['#8a1406', '#e8480c', '#ff9628', '#ffd878'])); k.glow(cv2.GaussianBlur(ft, (0, 0), 22 * s), '#ff5a18', .8); k.glow(cv2.GaussianBlur(ft, (0, 0), 50 * s), '#ff4a12', .5)
    # hilt: swept horns, grip, ring
    def horn(sg): return np.array([pt2(g - .015, 0), pt2(g - .045, sg * 60), pt2(g - .055, sg * 120), pt2(g - .02, sg * 176), pt2(g + .055, sg * 214), pt2(g + .16, sg * 226), pt2(g + .085, sg * 196), pt2(g + .045, sg * 160), pt2(g + .04, sg * 110), pt2(g + .065, sg * 62), pt2(g + .085, sg * 26), pt2(g + .085, 0)])
    from scipy.interpolate import splprep, splev
    def smooth(p):
        tck, _ = splprep([p[:, 0], p[:, 1]], s=0, k=3); q = splev(np.linspace(0, 1, 90), tck); return np.stack(q, 1)
    guard = np.clip(k.poly(smooth(horn(-1))) + k.poly(smooth(horn(1))) + k.poly([pt2(g - .05, -44), pt2(g + .1, -30), pt2(g + .1, 30), pt2(g - .05, 44), pt2(g - .1, 0)]), 0, 1)
    grip = k.poly([pt2(g + .07, -25), pt2(.86, -20), pt2(.86, 20), pt2(g + .07, 25)]); pom = k.blob(*pt2(.915, 0), 47 * s, 47 * s, .25); pom = (np.hypot(k.x - pt2(.915, 0)[0], k.y - pt2(.915, 0)[1]) < 44 * s).astype(np.float32); pom = cv2.GaussianBlur(pom, (0, 0), .9)
    hole = cv2.GaussianBlur((np.hypot(k.x - pt2(.915, 0)[0], k.y - pt2(.915, 0)[1]) < 23 * s).astype(np.float32), (0, 0), .9); pom = pom * (1 - hole)
    HL = [K(c='#ff8a40', r=260 * s, s=1.35, z=40, lo=.18), dict(x=cx - 500 * s, y=rim - 60, c='#ff7440', r=420 * s, s=.9, z=90), dict(x=cx + 460 * s, y=P['top'] - 60, c='#8f72ff', r=430 * s, s=.8, z=80)]
    for m, R in ((grip, 16), (pom, 11), (guard, 19)):
        nm = k.slope(k.puff(m, R * s), 1.5); 
        if m is grip: nm = nm + np.stack([0 * B, np.sin(A * 190) * .8], -1)
        k.solid(m, nm + k.slope(k.noise(26 * s, 4, sd + 85) * 5, .8), ('#0b0814', '#2a1d34', '#b8603c') if m is not grip else ('#0e0812', '#33161f', '#a04228'), HL); k.glow(k.rim(m, -.35, 1, 3.4 * s, sd + 86) * .95, '#ffab62', 1.); k.glow(k.rim(m, 1, -.4, 2.2 * s, sd + 87) * .5, '#a48cff', .8)
    gem = k.poly([pt2(g + .07, 0), pt2(g + .015, 21), pt2(g - .055, 0), pt2(g + .015, -21)]); k.put(gem, hexc('#5a0e10') * np.ones(3, np.float32), ramp(np.clip(1.1 - np.hypot(k.x - pt2(g, -5)[0], k.y - pt2(g, 0)[1]) / (30 * s), 0, 1), ['#c02408', '#ff7a1c', '#fff0b0'])); k.glow(k.fall(*pt2(g + .01, 0), 42 * s) ** 1.6, '#ff6a22', .8)
    # ---- chains that hold it
    def chain(a, b, sag, w0, w1, seed):
        t = np.linspace(0, 1, 400); X = a[0] + (b[0] - a[0]) * t; Y = a[1] + (b[1] - a[1]) * t + sag * 4 * t * (1 - t); M = np.zeros((H, W), np.float32); Hh = np.zeros((H, W), np.float32); d = 0; i = 0; flat = True
        while i < 399:
            w = w0 + (w1 - w0) * t[i] ** 1.4; ln = w * 1.55; j = i
            while j < 399 and math.hypot(X[j] - X[i], Y[j] - Y[i]) < ln * .74: j += 1
            mx, my, an = (X[i] + X[j]) / 2, (Y[i] + Y[j]) / 2, math.degrees(math.atan2(Y[j] - Y[i], X[j] - X[i])); o1 = np.zeros((H, W), np.uint8); pc = (int(mx * 16), int(my * 16))
            if flat: cv2.ellipse(o1, pc, (int(ln * 8 * 1.06), int(w * 8)), an, 0, 360, 255, max(2, int(w * .30)), cv2.LINE_AA, 4)
            else: cv2.ellipse(o1, pc, (int(ln * 8), int(w * 8 * .24)), an, 0, 360, 255, -1, cv2.LINE_AA, 4)
            M = np.maximum(M, o1.astype(np.float32) / 255); flat = not flat; i = j
        return M
    hl, hr = pt2(g + .02, -168), pt2(g + .02, 168)
    ends = [((-30, 60), 120, 60), ((2110, 130), 95, 60)] if shape == 'wide' else [((-40, 250), 70, 58), ((950, 300), 30, 54)]
    for i, (h, (e, sag, we)) in enumerate(zip((hl, hr), ends)):
        m = chain(h, e, sag, 15 * s, we, i); k.solid(m, k.slope(k.puff(m, 5), 2.2) + np.array([0, -.1], np.float32), ('#0c0914', '#30203a', '#c86a4a'), [K(c='#ff8a48', r=560 * s, s=1.3, z=60), dict(x=W * .5, y=-200, c='#7d64d8', r=500, s=.5, z=80)]); k.glow(k.rim(m, core[0] - (e[0] + h[0]) / 2, 260, 2.4, sd + 90 + i) * .8, '#ff8f4c', .95)
    # ---- drifting ash and heat between the blade and us
    hz = ss(.45, .8, k.noise(420 * s, 5, sd + 95, sy=.35)); band = np.exp(-((k.y - hor - 10 * s) / (70 * s)) ** 2); k.haze(hz * band * .34, '#a8381f', .3)
    # ---- the near cliffs, almost black, edged with fire; a small stronghold for scale
    def cliff(pts, seed, pal, z):
        m = k.rough(k.poly(pts), 10, 44, seed); n, cr, v = k.facets(84 * s, seed + 1, .55, 1.9, tilt=1.1); n2, c2, _ = k.facets(30 * s, seed + 2, .6, 1.7, tilt=.9)
        k.solid(m, n * .9 + n2 * .45, pal, [K(c='#ff7434', r=z * .62, s=1.5, z=60, lo=.22, hi=.8), dict(x=P['base'], y=H * .93, c='#ff5a26', r=230 * s, s=.8, z=50, lo=.2)], crack=.3 + .7 * cr * (.65 + .35 * c2), val=v); k.glow(k.rim(m, core[0] - np.mean([p[0] for p in pts]), -60, 5 * s, seed + 3) * .8, '#ff8a44', .9); return m
    if shape == 'wide':
        cliff([(1700, 900), (1716, 800), (1660, 745), (1690, 690), (1650, 640), (1712, 590), (1700, 545), (1772, 520), (1786, 455), (1850, 440), (1870, 380), (1950, 372), (2090, 330), (2090, 920)], sd + 110, ('#0a0812', '#1e1528', '#7c2c1e'), 620)
        cliff([(620, 910), (560, 800), (610, 742), (520, 690), (540, 640), (440, 600), (450, 540), (350, 500), (330, 420), (240, 396), (200, 330), (-20, 300), (-20, 920)], sd + 120, ('#090711', '#1b1326', '#6e281d'), 800)
    else:
        cliff([(690, 1400), (720, 1240), (680, 1160), (742, 1080), (720, 1010), (800, 950), (812, 880), (920, 850), (920, 1410)], sd + 110, ('#0a0812', '#1e1528', '#7c2c1e'), 560)
        cliff([(250, 1410), (200, 1250), (232, 1170), (150, 1090), (160, 1010), (90, 960), (80, 880), (-20, 850), (-20, 1410)], sd + 120, ('#090711', '#1b1326', '#6e281d'), 560)
    def hold(x, y, q, seed, face): # towers with lit windows
        rr = np.random.default_rng(seed); parts = []
        for dx, w, h in ((-52, 30, 64), (-18, 40, 118), (22, 34, 84), (56, 26, 50), (4, 96, 34)):
            X, w, h = x + dx * q, w * q, h * q; parts += [np.array([[X - w / 2, y + 30 * q], [X - w * .42, y - h], [X + w * .42, y - h], [X + w / 2, y + 30 * q]]), np.array([[X - w * .6, y - h], [X - w * .56, y - h - 9 * q], [X, y - h - (26 if h > 50 * q else 5) * q], [X + w * .56, y - h - 9 * q], [X + w * .6, y - h]])]
        m = np.clip(sum(k.poly(p) for p in parts), 0, 1); m = k.rough(m, 1.6, 12, seed); n, cr, v = k.facets(13 * q, seed, 1.4, .8, tilt=.6); k.solid(m, n * .25 + k.slope(k.puff(m, 9 * q), 1.6), ('#0c0914', '#22162a', '#8a3422'), [K(c='#ff7a36', r=360 * s, s=1.1, z=30, lo=.2)], crack=.7 + .3 * cr, val=v); k.glow(k.rim(m, face, -.2, 2.4, seed + 1), '#ffa35c', .95)
        for _ in range(int(15)): X, Y = x + rr.uniform(-60, 62) * q, y - rr.uniform(2, 92) * q; w = np.zeros((H, W), np.uint8); cv2.rectangle(w, (int((X - 1.7 * q) * 16), int((Y - 4 * q) * 16)), (int((X + 1.7 * q) * 16), int((Y + 3 * q) * 16)), 255, -1, cv2.LINE_AA, 4); w = w.astype(np.float32) / 255 * m; k.glow(w, '#ffd27a', 1.1); k.glow(cv2.GaussianBlur(w, (0, 0), 5 * q) * 2, '#ff7a26', .8)
    if shape == 'wide': hold(1838, 446, 1.05, sd + 140, -1); hold(392, 505, .95, sd + 141, 1)
    else: hold(842, 872, .72, sd + 140, -1); hold(66, 886, .72, sd + 141, 1)
    # ---- air: rays from the eruption, embers on the wind
    an = np.arctan2(k.y - core[1], k.x - core[0]); rr = np.random.default_rng(sd + 150); rb = rr.random(90); rb = sum(np.roll(rb, q) * w for q, w in ((-2, .1), (-1, .22), (0, .36), (1, .22), (2, .1))); ray = np.interp(an, np.linspace(-np.pi, np.pi, 91), np.append(rb, rb[0])); ray = ss(.42, .85, ray) * k.fall(*core, 330 * s) * ss(20, 220 * s, np.hypot(k.x - core[0], k.y - core[1])); k.glow(ray * .5 * ss(hor + 40 * s, hor - 160 * s, k.y), '#ff9a50', .6)
    e = np.zeros((H, W), np.float32); eb = np.zeros((H, W), np.float32)
    for i in range(int(420 * (1 if shape == 'wide' else .7))):
        u = rr.random(); a = rr.uniform(-3.1, .0); dd = 40 + 1000 * s * u ** .9; x, y = core[0] + math.cos(a) * dd * 1.15, core[1] + math.sin(a) * dd * .75 + rr.normal(0, 60) + 120 * u; q = rr.uniform(.6, 2.4) * (.6 + .9 * u); l = q * rr.uniform(1, 5); t = a + rr.normal(0, .4)
        o1 = e if i % 3 else eb; cv2.line(o1, (int(x * 8), int(y * 8)), (int((x + math.cos(t) * l) * 8), int((y + math.sin(t) * l) * 8)), float(rr.uniform(.4, 1)), max(1, int(q)), cv2.LINE_AA, 3)
    k.glow(e, '#ffb45a', 1.); k.glow(cv2.GaussianBlur(e, (0, 0), 3) * 1.4, '#ff6a20', .8); k.glow(cv2.GaussianBlur(eb, (0, 0), 1.6) * 1.3, '#ff8a3c', .8)
    k.detail = np.clip(cv2.GaussianBlur(np.maximum.reduce([bl, guard, grip, pom]), (0, 0), 10) * 1.3 + .8 * k.fall(*core, 180 * s) + .35 * ss(hor + 200, hor, k.y), 0, 1)
    vig = 1 - .34 * ss(.55, 1.15, np.hypot((k.x - cx * .5 - W * .25) / (W * .62), (k.y - H * .45) / (H * .75))); k.img *= vig[..., None]; k.em *= (vig ** .5)[..., None]
    # one point from winning: the eruption takes the sky
    S = np.clip(k.fall(*core, 330 * s, 300 * s) ** 1.3 * .55 + dens * lit * near * .55, 0, 1)[..., None] * hexc('#ff8a3c') + np.clip(cv2.GaussianBlur(k.em.max(-1), (0, 0), 16 * s) * .5, 0, 1)[..., None] * hexc('#ff6a28')
    return k, np.clip(S, 0, .85), np.arctan2(core[1] - k.y, core[0] - k.x) + 1.3
