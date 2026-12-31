"""Body: a fist of living stone, tall as a hill, punched up through the jungle that grew over its temple."""
from parts import *
LAY = dict(wide=dict(w=2070, h=900, s=1.0, f=(1285, 258), q=1.36, hor=610, sun=(960, 330), seed=4), tall=dict(w=900, h=1395, s=1.1, f=(560, 560), q=1.40, hor=900, sun=(250, 600), seed=6))
def rr_(x0, y0, x1, y1, r, sk=0.): # a block with rounded corners
    P = []
    for cx, cy, a in ((x1 - r, y0 + r, -1.571), (x1 - r, y1 - r, 0), (x0 + r, y1 - r, 1.571), (x0 + r, y0 + r, 3.142)): P += [(cx + r * math.cos(a + t) + sk * (cy + r * math.sin(a + t)), cy + r * math.sin(a + t)) for t in np.linspace(0, 1.571, 7)]
    return P
def scene(shape):
    P = LAY[shape]; W, H, s, q, hor = P['w'], P['h'], P['s'], P['q'], P['hor']; fx, fy = P['f']; sx, sy = P['sun']; wide = shape == 'wide'; k = Kit(W, H, P['seed']); sd = 9000 + P['seed'] * 100; rr = np.random.default_rng(sd); near = k.fall(sx, sy, 430 * s, 330 * s); SUN = lambda **a: dict(x=sx, y=sy, c='#ffc864', **a); F = lambda x, y: (fx + x * q, fy + y * q)
    # ---- late sun in a heavy, golden sky
    k.img[:] = ramp(np.clip(1 - np.hypot((k.x - sx) / (1150 * s), (k.y - sy) / (760 * s)), 0, 1), ['#0c1f22', '#1d3a2e', '#5a6a30', '#c08a34', '#ffd57c'])
    d, lit = k.clouds(260 * s, sd + 6, (sx, sy), sy=.36, warp=1.3, step=28); dens = ss(.46, .68, d) * ss(hor, hor - 160 * s, k.y); k.img = mix(k.img, ramp(lit * (.22 + 1.0 * near), ['#10242a', '#33452f', '#8a6a2c', '#eaa446', '#fff0b8']), dens * .85)
    ds = np.hypot(k.x - sx, k.y - sy); k.glow(ss(74 * s, 68 * s, ds) * .95, '#ffe9a8', 1.); k.glow(k.fall(sx, sy, 110 * s) ** 1.4, '#ffb040', .75); k.glow(k.fall(sx, sy, 300 * s) ** 1.6, '#f08a28', .35)
    # ---- hills and trees, each row paler the farther it stands
    def row(y, amp, R, seed, pal, hz, hc, rows=3, per=26, size=1., tone=.5, gap=None):
        q2 = np.random.default_rng(seed); g = q2.random(int(W / (150 * s)) + 6); yy = lambda x: y + amp * s * (np.interp(x / (150 * s) + 2, np.arange(len(g)), g) - .5) * 2 - (0 if gap is None else gap(x)); L = []
        xs = np.arange(-30, W + 31, 4.); m = k.poly(np.concatenate([np.stack([xs, yy(xs) + R * s * .3], 1), [[W + 30, H + 10], [-30, H + 10]]])); k.put(m, ramp(np.clip(.32 - (k.y - y) / (300 * s) + (k.noise(40 * s, 4, seed) - .5) * .5, 0, 1), pal[:3]))
        for j in range(rows):
            for x in np.arange(-30, W + 30, R * s * .8): X = x + q2.normal(0, R * .3 * s); l = abs(X - sx) / (W * .6); L.append((X, yy(X) + j * R * s * .95 + q2.normal(0, R * .3 * s), R * s * q2.uniform(.6, 1.35), np.clip(tone * (1.25 - .7 * l) - j * .13 + q2.normal(0, .06), 0, 1)))
        mk = np.maximum(m, dabs(k, L, pal, (sx, sy), seed + 1, size * s, per)); k.haze(mk * hz * (.55 + .45 * near), hc, .05); return mk
    row(hor - 66 * s, 34, 26, sd + 10, ['#33502e', '#5a6e30', '#9a8c3a', '#e0b458'], .60, '#d0983c', 2, 14, .6); row(hor - 22 * s, 42, 32, sd + 12, ['#1c3a2a', '#3a5c2c', '#7c8a34', '#dcb850'], .38, '#a8863a', 3, 18, .75)
    def ziggurat(x, y, w, h, hz, seed): # other temples, lost in the haze
        ps = []
        for i in range(5): a = w * (1 - i * .17); ps.append(np.array([(x - a, y - h * i / 5.6), (x - a * .97, y - h * (i + 1) / 5.6), (x + a * .97, y - h * (i + 1) / 5.6), (x + a, y - h * i / 5.6)]))
        ps.append(np.array([(x - w * .16, y - h * .85), (x - w * .16, y - h * 1.08), (x + w * .16, y - h * 1.08), (x + w * .16, y - h * .85)])); m = k.rough(np.clip(sum(k.poly(p) for p in ps), 0, 1), 5 * s, 20 * s, seed); n, c, v = k.facets(20 * s, seed + 1, 1.4, .7, tilt=.7); k.solid(m, n + np.array([0, -.3], np.float32), ('#16241c', '#363f28', '#a87c40'), [SUN(r=520 * s, s=.9, z=60, lo=.2)], crack=.6 + .4 * c, val=v); k.haze(m * hz, '#94743a', .04)
    def tree(x, y, h, R, hz, seed, pal, tone): # one of the giants that stand above the canopy
        q2 = np.random.default_rng(seed); ln = q2.normal(0, .12) * h; pts = [(x, y), (x + ln * .2, y - h * .4), (x + ln, y - h * .82)]; out = []
        for a, b, c in ((pts, .032 * h, .014 * h), ([pts[2], (x + ln - R * .5, y - h * .95)], .012 * h, .005 * h), ([pts[2], (x + ln + R * .55, y - h * .97)], .012 * h, .005 * h), ([(x + ln * .5, y - h * .6), (x + ln * .5 + R * .7, y - h * .76)], .010 * h, .004 * h)):
            p = np.array(a, float); d = np.gradient(p, axis=0); l = np.hypot(*d.T)[:, None]; nn = np.stack([-d[:, 1], d[:, 0]], 1) / l; w = np.linspace(b, c, len(p))[:, None]; out.append(np.concatenate([p + nn * w, (p - nn * w)[::-1]]))
        m = k.rough(np.clip(sum(k.poly(p) for p in out), 0, 1), 2.5 * s, 16 * s, seed); k.solid(m, np.stack([np.sign(sx - x) * .5 * np.ones((H, W)), np.zeros((H, W))], -1).astype(np.float32) + k.slope(k.noise(10 * s, 3, seed, sy=4) * 6, .8), ('#070f0c', '#1c2418', '#a8742c'), [SUN(r=560 * s, s=.6, z=60, lo=.2)]); L = []
        for ox, oy, rx, ry in ((0, -.98, 1., .20), (-.45, -.90, .6, .15), (.55, -.92, .62, .15), (.6, -.75, .36, .10)):
            for _ in range(int(16 * rx)): a = q2.uniform(-1, 1); b = q2.uniform(-1, .6) * math.sqrt(1 - a * a); L.append((x + ln + (ox + a * rx) * R, y + h * oy + b * ry * h, R * .17 * q2.uniform(.7, 1.3), np.clip(tone + .28 * (-b) + .22 * np.sign(sx - x) * a, .05, 1)))
        L.sort(key=lambda t: t[1]); mk = np.maximum(m, dabs(k, L, pal, (sx, sy), seed + 1, .85 * s, 26)); k.haze(mk * hz * (.6 + .4 * near), '#a88038', .04)
    row(hor - 70 * s, 36, 40, sd + 13, ['#12281c', '#26442a', '#5c6e2e', '#c89c44'], .40, '#a8823a', 5, 22, 1.05, .46, lambda x: 165 * s * (1 - math.exp(-((x - (sx + fx) / 2) / (470 * s)) ** 2)) if np.isscalar(x) else 165 * s * (1 - np.exp(-((x - (sx + fx) / 2) / (470 * s)) ** 2)))
    TR = ['#0a1c14', '#1c3c20', '#48662a', '#a89a3c', '#ffe084']
    for a in ([(520, hor + 20, 150, 170, .62), (1790, hor + 10, 120, 130, .66)] if wide else [(120, hor + 10, 130, 150, .6)]): ziggurat(a[0], a[1], a[2] * s, a[3] * s, a[4], sd + 15 + int(a[0]))
    for i, a in enumerate([(420, hor + 40, 330, 130, .34), (1660, hor + 40, 330, 120, .36), (640, hor + 40, 240, 96, .46), (250, hor + 60, 420, 150, .20), (110, hor + 60, 500, 170, .08), (1800, hor + 60, 450, 150, .16), (1960, hor + 60, 540, 180, .06)] if wide else [(60, hor + 40, 330, 100, .42), (800, hor + 40, 380, 110, .34), (890, hor + 60, 540, 140, .16)]): tree(a[0], a[1], a[2] * s, a[3] * s, a[4], sd + 300 + 9 * i, TR, .5)
    # mist lying in the valley
    row(hor + 24 * s, 30, 30, sd + 18, ['#14291c', '#2a4626', '#606e2e', '#c49a44'], .30, '#a07e3a', 3, 22, .85, .5); k.haze(np.exp(-((k.y - hor + 6 * s) / (46 * s)) ** 2) * (.2 + .6 * k.noise(300 * s, 4, sd + 14, sy=.25)), '#e0ac54', .12)
    # ---- the temple: broad steps, broken and mossed
    STO = ('#0c1512', '#3a3f2e', '#c89c5c'); TL = [SUN(r=640 * s, s=1.25, z=170, lo=.12), dict(x=fx + 700 * s, y=fy - 300 * s, c='#5cb4a0', r=620 * s, s=.5, z=200)]
    ty = hor + 40 * s; moss = lambda m, a, seed: setattr(k, 'img', mix(k.img, k.img * hexc('#94965a') * 1.08 + hexc('#0a1406'), m * a * ss(.46, .62, k.noise(38 * s, 5, seed))))
    for i in range(6):
        w0 = (440 - i * 46) * s; yb, yt = ty + (96 - i * 34) * s, ty + (96 - (i + 1) * 34) * s; m = k.rough(k.poly([(fx - w0, yb), (fx - w0 + 9 * s, yt), (fx + w0 - 9 * s, yt), (fx + w0, yb)]), 3.5 * s, 18 * s, sd + 20 + i); bl = np.floor((k.x + (i % 2) * 24 * s) / (46 * s)); v = np.mod(np.sin(bl * 12.9 + i * 7.7) * 43758.5, 1).astype(np.float32); jo = np.abs(np.mod((k.x + (i % 2) * 24 * s) / (46 * s), 1) - .5); top = ss(yt + 7 * s, yt + 3 * s, k.y); w2 = k.noise(20 * s, 4, sd + 27); k.solid(m, np.stack([(v - .5) * .5, -.1 - top * 2.2], -1).astype(np.float32) + k.slope(w2 * 9, .7), STO, TL, crack=.35 + .65 * ss(.5, .47, jo), val=v * .7 + w2 * .3); moss(m, .55, sd + 28 + i)
        k.img *= (1 - .45 * m * ss(yb - 9 * s, yb, k.y))[..., None]
    st = k.poly([(fx - 60 * s, ty + 98 * s), (fx - 40 * s, ty - 108 * s), (fx + 40 * s, ty - 108 * s), (fx + 60 * s, ty + 98 * s)]); tr = np.mod((k.y - ty) / (8.2 * s), 1); k.solid(st, np.stack([0 * tr, np.where(tr < .4, -1.8, .3)], -1).astype(np.float32), STO, TL, val=k.noise(16 * s, 3, sd + 36)); moss(st, .4, sd + 37)
    # ---- the arm and fist
    FL = [SUN(r=560 * s, s=1.55, z=150, lo=.10, hi=.7), dict(x=fx + 620 * s, y=fy - 380 * s, c='#58c0ac', r=520 * s, s=.65, z=110, lo=.2), dict(x=fx - 10 * q, y=fy + 330 * q, c='#ff9a3c', r=130 * s, s=.8, z=70, lo=.1)]; PAL = ('#0b1210', '#37392c', '#cf9c58'); whole = np.zeros((H, W), np.float32)
    n1, c1, v1 = k.facets(44 * q, sd + 40, 1., 1., tilt=.75); n2, c2, v2 = k.facets(17 * q, sd + 41, 1., 1., tilt=.6); pit = k.noise(9 * q, 3, sd + 42)
    def stone(pts, Rr, sh=.9, seed=0, lift=0., rim=True):
        nonlocal whole
        m = k.rough(k.poly([F(*p) for p in pts]), 2.6 * q, 20 * q, sd + 50 + seed); b = cv2.GaussianBlur(m, (0, 0), 11 * q); k.img *= (1 - sh * .8 * np.clip(b - m, 0, 1) * 1.6)[..., None]; h = k.puff(m, Rr * q); ed = ss(0, 7 * q, cv2.distanceTransform((m > .5).astype(np.uint8), cv2.DIST_L2, 5)); k.solid(m, k.slope(h, 1.25) + n1 * .55 + n2 * .30 + k.slope(pit * 5, .7), PAL, FL, crack=(.45 + .55 * c1 * (.7 + .3 * c2)) * (.5 + .5 * ed), val=v1 * .6 + v2 * .4, tone=lift); whole = np.maximum(whole, m)
        if rim: k.glow(k.rim(m, sx - fx, sy - fy - 120, 4.4 * q, sd + 70 + seed) * .95, '#ffdc90', .9); k.glow(k.rim(m, 1, -.6, 3 * q, sd + 90 + seed) * .55, '#8ce4cc', .7)
        return m
    arm = stone([(-104, 170), (120, 168), (140, 250), (152, 330), (-136, 330), (-122, 250)], 70, seed=1)
    for y0, y1, w0, w1 in ((222, 262, 134, 140), (296, 312, 150, 152)): # bronze bands with old light in their carving
        b = k.rough(k.poly([F(-w0 + 8, y0), F(w0 + 16, y0 - 4), F(w1 + 18, y1 - 4), F(-w1 + 8, y1)]), 1.6 * q, 14 * q, sd + 45); un = ((k.x - fx) / q - 12) / w0; un = np.clip(un, -.94, .94); k.solid(b, np.stack([un / np.sqrt(1 - un * un), 0 * un], -1).astype(np.float32) + k.slope(k.puff(b, 7 * q), .9), ('#1c0f0a', '#6a4020', '#f0ac50'), FL, val=k.noise(14 * q, 3, sd + 46)); k.glow(k.rim(b, 0, -1, 2.6 * q, sd + 47) * .8, '#ffdc94', .9)
        if y1 - y0 > 30: ph = np.mod(np.arcsin(un) * 4.6, 1); zz = np.abs((k.y - fy) / q - (y0 + y1) / 2 + 2 - (np.abs(ph - .5) * 4 - 1) * 9); g = b * ss(3.4, 1.8, zz); k.glow(g, '#ffd070', 1.1); k.glow(cv2.GaussianBlur(g, (0, 0), 7 * q) * 1.4, '#ff8c24', .8)
    stone([(-150, 20), (-60, -10), (120, -6), (166, 30), (176, 96), (150, 160), (118, 200), (-102, 204), (-140, 150), (-162, 84)], 60, seed=2)
    tops = (-104, -130, -140, -122)
    for i, x0 in enumerate((-160, -82, -2, 78)): stone(rr_(x0, tops[i], x0 + 79, tops[i] + 98, 28, -.03), 32, seed=3 + i)
    for i, x0 in enumerate((-156, -79, 0, 79)): stone(rr_(x0, tops[i] + 84, x0 + 73, tops[i] + 84 + (84, 98, 104, 92)[i], 25, -.03), 26, seed=8 + i, lift=-.03)
    th = smooth([(190, 138), (150, 146), (96, 104), (30, 92), (-34, 98), (-70, 72), (-58, 38), (-6, 28), (70, 20), (136, 32), (186, 72), (202, 112)], 80, True); stone([tuple(p) for p in th], 36, seed=14, lift=.03); nail = k.poly([F(*p) for p in rr_(-60, 42, -22, 80, 14)]); k.img *= (1 - .22 * nail)[..., None]; k.glow(k.rim(nail, -1, -1, 2 * q, sd + 48) * .6, '#ffd890', .7)
    # light deep in the cracks of the stone: it is alive
    cr = whole * ss(.10, .02, c1) * ss(.42, .66, k.noise(90 * q, 3, sd + 49)) * k.fall(*F(20, 90), 150 * q, 190 * q); k.glow(cr, '#ffc050', 1.); k.glow(cv2.GaussianBlur(cr, (0, 0), 6 * q) * 1.5, '#ff7c1c', .7)
    # moss on every upper surface, leaves in the gaps, vines hanging down
    up = np.clip(whole - np.roll(whole, int(9 * q), 0), 0, 1); moss(whole, .34, sd + 100); GR = ['#0a1c12', '#1c4420', '#4a7c2a', '#a4b440', '#ffe48c']; L = []
    for x, y, n, r in ((-120, -102, 9, 12), (-40, -132, 5, 9), (40, -140, 9, 12), (120, -120, 7, 11), (170, 40, 9, 13), (150, 130, 6, 12), (-150, 60, 7, 12), (-10, 60, 5, 8), (-140, 300, 22, 17), (150, 300, 22, 17), (0, 322, 26, 17), (-100, 205, 6, 10), (80, -32, 4, 8), (-80, -24, 4, 8)):
        for _ in range(n): a, b = rr.normal(0, 26), rr.normal(0, 9); X, Y = F(x + a, y + b); L.append((X, Y, r * q * rr.uniform(.6, 1.3), rr.uniform(.35, .75)))
    dabs(k, L, GR, (sx, sy), sd + 101, .8 * s, 20, .15)
    for i in range(34):
        x, y = [(-150, -70), (-80, -30), (0, -40), (78, -40), (156, -50), (150, 90), (-130, 100), (-116, 262), (128, 262), (20, 130)][i % 10]; x += rr.normal(0, 16); y += rr.normal(0, 10); ln = rr.uniform(30, 120) * q; m = np.zeros((H, W), np.uint8); X, Y = F(x, y)
        if whole[min(H - 1, int(Y + ln * .4)), min(W - 1, int(X))] < .5: continue
        for j in range(int(ln / (6 * q))): cv2.ellipse(m, (int((X + math.sin(j * .35 + i) * 3 * q) * 16), int((Y + j * 6 * q) * 16)), (int(3.6 * q * 16 * (1 - j * 6 * q / ln * .6)), int(5 * q * 16)), rr.normal(0, 28), 0, 360, 255, -1, cv2.LINE_AA, 4)
        k.put(m.astype(np.float32) / 255 * .92, mix(hexc('#10280f'), hexc('#7c9a34'), rr.random() * (.9 if x < 0 else .5)) * np.ones(3, np.float32))
    # ---- trees crowding the steps
    gap = lambda x: -64 * s * np.exp(-((x - fx) / (250 * s)) ** 2); G2 = ['#07160f', '#143420', '#34602a', '#8c9c38', '#ffe07c']
    row(hor + 74 * s, 40, 40, sd + 120, G2, .16, '#a8883c', 3, 26, 1., .55, gap); k.haze(np.exp(-((k.y - hor - 128 * s) / (34 * s)) ** 2) * (.2 + .8 * k.noise(260 * s, 4, sd + 121, sy=.25)) * .55, '#e0ac50', .15); row(hor + 158 * s, 34, 54, sd + 124, ['#040f0c', '#0c261a', '#224a26', '#66802e', '#e8c860'], .04, '#8c7434', 4, 30, 1.25, .46, gap)
    # a stream coming down from the temple, full of sky
    SP = [(1262, hor + 118), (1190, hor + 150), (1235, hor + 190), (1120, hor + 240), (1130, H + 20)] if wide else [(548, hor + 130), (500, hor + 180), (540, hor + 240), (430, hor + 330), (450, H + 20)]; c = smooth(SP, 80); wd = np.linspace(8, 175 if wide else 150, 80) ** 1.0 * s; j = np.random.default_rng(sd + 126).normal(0, .10, 14); wd = wd * (1 + np.interp(np.arange(80) / 6, np.arange(14), j)); wm = k.rough(k.poly(np.concatenate([np.stack([c[:, 0] - wd, c[:, 1]], 1), np.stack([c[:, 0] + wd, c[:, 1]], 1)[::-1]])), 10 * s, 26 * s, sd + 127); dep = np.clip((k.y - hor - 110 * s) / (H - hor - 110 * s), 0, 1); rp = k.noise(16 * s, 4, sd + 128, sx=4.5, sy=.4); tone = np.clip(.62 - .42 * dep + (rp - .5) * 1.1, 0, 1); k.put(wm, ramp(tone, ['#0a1c18', '#2c4a30', '#a07c34', '#f0b850']), ramp(np.clip(tone - .35, 0, 1), ['#000000', '#5a3408', '#ffc860'])); k.glow(wm * ss(.62, .74, rp) * (.4 + .6 * (1 - dep)), '#ffe6a0', .85)
    edge = []
    for i in range(6, 80, 2):
        for sg in (-1, 1): edge.append((c[i, 0] + sg * (wd[i] + 6 * s) + rr.normal(0, 8), c[i, 1] + rr.normal(0, 6), (14 + 30 * i / 80) * s * rr.uniform(.7, 1.3), .62 - .3 * i / 80 + rr.normal(0, .1)))
    dabs(k, edge, G2, (sx, sy), sd + 129, (.8 if wide else .9) * s, 26)
    # shafts of sun
    ry = rays(k, sx, sy, sd + 130, 620 * s, 60 * s, 300 * s, 70, .40, .8); k.glow(ry * .62, '#ffb84c', .62)
    # ---- the near jungle: great leaves, almost black, their edges on fire
    def frond(x, y, an, L0, wd, seed, col=('#030a08', '#0c2416', '#3a5a20')): # one long leaf cut into fingers
        q3 = np.random.default_rng(seed); t = np.linspace(0, 1, 26); bend = q3.uniform(.5, 1.1) * (1 if math.cos(an) > 0 else -1); A = an + bend * t ** 1.4; X = x + np.cumsum(np.cos(A)) * L0 / 26; Y = y + np.cumsum(np.sin(A)) * L0 / 26; ps = []
        for j in range(2, 26):
            w = wd * math.sin(min(1, t[j] * 1.25 + .12) * 3.0) ** .8 * (1.02 - t[j] * .75)
            for sg in (-1, 1): a = A[j] + sg * (1.15 - .5 * t[j]); ex, ey = X[j] + math.cos(a) * w, Y[j] + math.sin(a) * w + w * .18; nx, ny = -math.sin(a) * wd * .085, math.cos(a) * wd * .085; ps.append(np.array([(X[j] - nx, Y[j] - ny), ((X[j] + ex) / 2 + nx, (Y[j] + ey) / 2 + ny), (ex, ey), ((X[j] + ex) / 2 - nx * 1.2, (Y[j] + ey) / 2 - ny * 1.2)]))
        m = np.clip(sum(k.poly(p) for p in ps), 0, 1); stn = np.zeros((H, W), np.uint8); cv2.polylines(stn, [np.int32(np.stack([X, Y], 1) * 16)], False, 255, max(2, int(wd * .05)), cv2.LINE_AA, 4); m = np.maximum(m, stn.astype(np.float32) / 255); tn = np.clip(.25 + .5 * near + (k.noise(30 * s, 3, seed) - .5) * .7 - (k.y - y) / (900 * s) * 0, 0, 1); k.put(m, ramp(tn * .9, col)); k.glow(k.rim(m, sx - x, sy - y - 100, 2.6 * s, seed + 1) * .75, '#ffca60', .8)
    if wide: FR = [(-30, 820, -.75, 420, 120), (60, 930, -1.05, 460, 125), (-40, 640, -.35, 330, 100), (250, 960, -1.2, 330, 95), (2110, 800, -2.4, 430, 120), (2000, 930, -2.05, 430, 120), (2110, 610, -2.8, 330, 100), (1800, 960, -1.95, 300, 90), (-40, 20, .55, 340, 105), (2110, 0, 2.6, 330, 105)]
    else: FR = [(-30, 1260, -.8, 380, 105), (60, 1410, -1.1, 400, 110), (-40, 1080, -.4, 270, 85), (930, 1250, -2.35, 380, 105), (850, 1410, -2.05, 380, 105), (930, 1060, -2.75, 260, 85), (-40, 60, .6, 330, 100), (940, 30, 2.55, 330, 100)]
    for i, f in enumerate(FR): frond(*f, sd + 140 + 3 * i)
    bd = np.zeros((H, W), np.uint8) # birds, for scale
    for i in range(13): x, y, z = (fx - rr.uniform(170, 420) * s, fy + rr.uniform(-210, 40) * s, rr.uniform(4, 9) * s); cv2.polylines(bd, [np.int32(np.array([(x - z, y - z * .5), (x - z * .4, y - z * .1), (x, y + z * .1), (x + z * .4, y - z * .15), (x + z, y - z * .6)]) * 16)], False, 230, 2 if z > 6 else 1, cv2.LINE_AA, 4)
    k.put(bd.astype(np.float32) / 255, hexc('#14180e') * np.ones(3, np.float32))
    n = 260; e = dots(k, zip(rr.uniform(0, W, n), rr.uniform(hor * .75, H, n)), .6, 2.2, sd + 180); e *= .3 + ry * 2 + near * .6; k.glow(np.clip(e, 0, 1), '#ffe8a0', 1.); k.glow(cv2.GaussianBlur(e, (0, 0), 4 * s) * 2.2, '#ffb440', .7)
    k.detail = np.clip(cv2.GaussianBlur(whole, (0, 0), 10) * 1.1 + .2, 0, 1); vignette(k, fx, .42, .36)
    S = np.clip(k.fall(sx, sy, 420 * s, 320 * s) ** 1.3 * .5 + ry * .55 + cv2.GaussianBlur(cr, (0, 0), 8) * 1.2, 0, 1)[..., None] * hexc('#ffbc4c') + np.clip(cv2.GaussianBlur(k.em.max(-1), (0, 0), 14 * s) * .45, 0, 1)[..., None] * hexc('#ff9c34')
    return k, np.clip(S, 0, .8), np.arctan2(k.y - sy, k.x - sx) + .6
