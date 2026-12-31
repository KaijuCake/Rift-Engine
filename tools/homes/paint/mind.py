"""Mind: an observatory above the clouds, its great brass rings turning around a captured star."""
from parts import *
LAY = dict(wide=dict(w=2070, h=900, c=(1275, 268), R=214, s=1.0, dy=548, hor=640, seed=3), tall=dict(w=900, h=1395, c=(560, 470), R=236, s=1.1, dy=790, hor=900, seed=5))
def scene(shape):
    P = LAY[shape]; W, H, s, R, hor, dy = P['w'], P['h'], P['s'], P['R'], P['hor'], P['dy']; cx, cy = P['c']; wide = shape == 'wide'; k = Kit(W, H, P['seed']); sd = 7000 + P['seed'] * 100; rr = np.random.default_rng(sd); near = k.fall(cx, cy, 420 * s, 330 * s); star = lambda **a: dict(x=cx, y=cy, c='#a8d4ff', **a)
    # ---- the sky, slowly turning around the star
    k.img[:] = ramp(np.clip(k.y / hor, 0, 1) * .6 + near * .25, ['#04061c', '#0a1140', '#1b2a78', '#3a56b4', '#8fb4ec'])
    X, Y, r, a = rot(k, cx, cy, -1.15, .62, 150 * s); T = lambda im: cv2.remap(im, X, Y, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT)
    n1 = T(k.noise(190 * s, 6, sd + 1, gain=.55)); n2 = T(k.noise(60 * s, 5, sd + 2, sx=1.5)); arm = .5 + .5 * np.cos(2 * a + 1.1 + (n1 - .5) * 5); fal = np.exp(-(r / (980 * s)) ** 1.6); gal = np.clip(arm * .75 + (n2 - .5) * 1.1 + (n1 - .5) * .9, 0, 1) * fal
    k.img = mix(k.img, ramp(gal * 1.15, ['#070a2a', '#1a1c6a', '#4238a8', '#6f7fe0', '#cfe4ff']), ss(.12, .6, gal) * .9); k.glow(ss(.55, 1., gal) * .8, '#9ab8ff', .55); k.glow(ss(.58, .75, n2) * arm * fal * ss(140 * s, 420 * s, r), '#c878ff', .28)
    dust = ss(.55, .75, T(k.noise(110 * s, 5, sd + 3, sx=2))) * (1 - arm) * fal; k.img *= (1 - dust * .55)[..., None]; k.em *= (1 - dust * .6)[..., None]
    N = 900 if wide else 620; k.glow(dots(k, zip(rr.uniform(0, W, N), rr.uniform(0, hor, N)), .3, 1.1, sd + 4, (.15, .9)), '#dceaff', .95)
    for i in range(16 if wide else 11):
        x, y, q = rr.uniform(0, W), rr.uniform(0, hor * .72), rr.uniform(.5, 1.) * s; l = np.exp(-np.abs(k.x - x) / (9 * q)) * np.exp(-((k.y - y) / (1.1 * q)) ** 2) + np.exp(-np.abs(k.y - y) / (13 * q)) * np.exp(-((k.x - x) / (1.1 * q)) ** 2); k.glow(l + k.fall(x, y, 5 * q) ** 1.6 * .6, '#e4f0ff' if i % 3 else '#ffd9a0', .95)
    # figures drawn between the stars
    for pts in ([[(210, 120), (300, 200), (420, 170), (520, 262), (470, 372), (300, 200)], [(640, 92), (748, 150), (800, 262), (700, 330)], [(1730, 90), (1820, 170), (1950, 140), (1900, 270), (1820, 170)]] if wide else [[(90, 210), (190, 280), (150, 400), (70, 480)], [(700, 90), (800, 160), (760, 260), (850, 330)]]):
        m = np.zeros((H, W), np.uint8); cv2.polylines(m, [np.int32(np.array(pts) * 16)], False, 120, 1, cv2.LINE_AA, 4); k.glow(m.astype(np.float32) / 255, '#8fb4ff', .7)
        for x, y in pts: k.glow(k.fall(x, y, 4.6 * s) ** 1.5, '#e8f4ff', 1.)
    for (x0, y0, l) in ([(560, 60, 210), (1880, 330, 120)] if wide else [(330, 110, 180)]): # falling stars
        t = ((x0 - k.x) * .88 + (k.y - y0) * .47) / (l * s); d = np.abs((k.x - x0) * .47 + (k.y - y0) * .88); k.glow(np.clip(1 - t, 0, 1) * (t > 0) * np.exp(-(d / (1.5 * s)) ** 2), '#dcecff', .95)
    k.haze(ss(hor - 240 * s, hor, k.y) * .42 * (.4 + near), '#8a6cc8', .15)
    # ---- far peaks standing out of a sea of cloud
    def peaks(base, h0, h1, wd, seed, pal, hz, hc):
        q = np.random.default_rng(seed); ps = []; x = -80
        while x < W + 80: w = wd * s * q.uniform(.6, 1.4); h = q.uniform(h0, h1) * s * (.35 + .65 * min(1, abs(x - cx) / (420 * s))); ps.append(np.array([(x - w, base + 80), (x - w * .55, base - h * .35), (x - w * .22, base - h * .72), (x - w * .05, base - h), (x + w * .08, base - h * .93), (x + w * .3, base - h * .6), (x + w * .6, base - h * .28), (x + w, base + 80)])); x += w * q.uniform(.6, 1.1)
        m = k.rough(np.clip(sum(k.poly(p) for p in ps), 0, 1), 9 * s, 40 * s, seed); n, c, v = k.facets(50 * s, seed + 1, .6, 1.7, tilt=1.1); k.solid(m, n, pal, [star(r=620 * s, s=1.2, z=110, lo=.15)], crack=.5 + .5 * c, val=v); k.haze(m * hz * (.3 + .7 * ss(base - h1 * s, base, k.y)), hc)
    peaks(hor + 6, 90, 250, 120, sd + 10, ('#121846', '#2a3576', '#7088c4'), .66, '#5a62b4'); CP = ['#10123c', '#2b3170', '#5c68b0', '#a4b4e4', '#f4f4ff']
    puffs(k, bank(k, hor - 26 * s, 60 * s, 62 * s, sd + 20), CP, (cx, cy), sd + 21, em=.12, gain=(.42, 1.05), reach=520 * s); peaks(hor + 60 * s, 90, 300, 150, sd + 12, ('#0a0d30', '#1a2354', '#5872b0'), .34, '#38418c')
    # ---- the observatory: a drum with a split dome, and its lesser towers
    BR = ('#120d24', '#54403c', '#e0a552'); ST = ('#090c2c', '#222e6c', '#7f9ee0'); L = [star(r=330 * s, s=1.35, z=80, lo=.1), dict(x=cx - 700 * s, y=cy - 100 * s, c='#7a6cf0', r=600 * s, s=.55, z=200)]
    peak = k.rough(k.poly([(cx - 470 * s, H + 10), (cx - 372 * s, dy + 210 * s), (cx - 300 * s, dy + 150 * s), (cx - 262 * s, dy + 96 * s), (cx + 250 * s, dy + 92 * s), (cx + 300 * s, dy + 160 * s), (cx + 390 * s, dy + 220 * s), (cx + 500 * s, H + 10)]), 13 * s, 50 * s, sd + 30); n, c, v = k.facets(58 * s, sd + 31, .6, 1.7, tilt=1.1); k.solid(peak, n, ('#070a28', '#1b2560', '#6a8cd6'), [star(r=460 * s, s=1.3, z=130, lo=.2)], crack=.35 + .65 * c, val=v)
    win = np.zeros((H, W), np.uint8)
    def turret(x, base, h, w, cap, gold=True):
        m, nn, u = tower(k, x, base - h, base, w * .92, w); br = .5 + .25 * (k.noise(26 * s, 3, sd + 40) - .5) ; k.solid(m, nn * .9 + k.slope(br * 5, .7), ST, L, val=br); 
        for q in (0., .5, 1.): b, bn, _ = tower(k, x, base - h * q - 5 * s, base - h * q + 4 * s, w * 1.08); k.solid(b, bn, BR, L)
        d, dn, du, dv = dome(k, x, base - h - 4 * s, w * 1.02, cap); rib = np.abs(np.mod(np.arcsin(np.clip(du / np.sqrt(np.clip(1 - dv * dv, .05, 1)), -1, 1)) * 3.2, 1) - .5); k.solid(d, dn + np.stack([(rib > .42) * .8, 0 * rib], -1).astype(np.float32), BR if gold else ST, L, occ=.62 + .38 * ss(.02, .12, .5 - rib)); k.glow(k.rim(d, 0, -1, 3 * s, sd + 41) * .8, '#ffe0a0', .8); k.glow(k.rim(m, cx - x + .1, cy - base, 3 * s, sd + 42) * .7, '#b4d4ff', .8)
        for j in range(int(h / (26 * s))):
            for q in (-.45, .1, .55): 
                if rr.random() < .62: rect(k, x + q * w, base - h * .12 - j * 26 * s, 4.4 * s, 9 * s, win)
        spire = k.poly([(x - 2.2 * s, base - h - w * cap), (x, base - h - w * cap - 34 * s), (x + 2.2 * s, base - h - w * cap)]); k.put(spire, hexc('#c89a58') * np.ones(3, np.float32))
    for x, b, h, w in ((-232, 100, 96, 25), (236, 98, 128, 28), (-176, 104, 150, 30), (182, 104, 84, 34)): turret(cx + x * s, dy + b * s, h * s, w * s, .95)
    m, nn, u = tower(k, cx, dy - 4 * s, dy + 118 * s, 128 * s, 140 * s); br = .5 + .25 * (k.noise(30 * s, 3, sd + 43) - .5); k.solid(m, nn * .9 + k.slope(br * 5, .7), ST, L, val=br); ph = np.arcsin(np.clip(u, -1, 1)) * 5.2; ar = m * ss(.30, .24, np.abs(np.mod(ph, 1) - .5)) * ss(dy + 30 * s, dy + 34 * s, k.y + 40 * s * (np.abs(np.mod(ph, 1) - .5)) ** 2 * 4) * ss(dy + 98 * s, dy + 96 * s, k.y); k.put(ar * .95, hexc('#0a0c28') * np.ones(3, np.float32), ramp(np.clip(.95 - np.abs(k.y - dy - 80 * s) / (62 * s), 0, 1), ['#140a10', '#8a4a18', '#ffb84e', '#fff0c0']) * .85)
    for q, w in ((-4, 134), (16, 131), (106, 141)): b, bn, _ = tower(k, cx, dy + q * s, dy + (q + 10) * s, w * s); k.solid(b, bn, BR, L); k.glow(k.rim(b, 0, -1, 2.4 * s, sd + 44) * .7, '#ffdc98', .8)
    d, dn, du, dv = dome(k, cx, dy - 2 * s, 126 * s, .86); rib = np.abs(np.mod(np.arcsin(np.clip(du / np.sqrt(np.clip(1 - dv * dv, .05, 1)), -1, 1)) * 4.1, 1) - .5); wear = k.noise(24 * s, 4, sd + 45); k.solid(d, dn * .9 + k.slope(wear * 7, .7), BR, L, occ=.6 + .4 * ss(.01, .10, .5 - rib), val=wear); k.glow(k.rim(d, 0, -1, 4 * s, sd + 46) * .9, '#ffe4ac', .9)
    slit = d * ss(26 * s, 22 * s, np.abs(k.x - cx) + (k.y - dy) * .05); k.put(slit, hexc('#1a2a70') * np.ones(3, np.float32), ramp(np.clip((dy - k.y) / (110 * s) * .7 + .4, 0, 1), ['#1c3490', '#5c9cf4', '#d8f2ff']) * .95)
    beam = ss(24 * s + 0 * k.y, 0, np.abs(k.x - cx) * (1 - .25 * np.clip((dy - k.y) / (dy - cy), 0, 1))) * ss(dy - 90 * s, dy - 110 * s, k.y) * ss(cy - 20 * s, cy + 40 * s, k.y); k.glow(beam * .7, '#8cc4ff', .9)
    wf = win.astype(np.float32) / 255; k.glow(wf, '#ffd48a', 1.1); k.glow(cv2.GaussianBlur(wf, (0, 0), 5 * s) * 2, '#ff9c44', .7)
    # ---- the rings. Each one passes behind the star and then in front of it
    def ring(R0, asp, ang, wd, seed, part, pal=BR):
        co, si = math.cos(ang), math.sin(ang); X, Y = (k.x - cx) * co + (k.y - cy) * si, -(k.x - cx) * si + (k.y - cy) * co; d = np.hypot(X, Y / asp); t = np.arctan2(Y / asp, X); foreshort = np.sqrt((np.cos(t)) ** 2 + (asp * np.sin(t)) ** 2) ; half = wd * s * (.55 + .45 * (Y > 0)) * np.clip(foreshort * 1.1, .42, 1); m = np.clip(half - np.abs(d - R0) * np.clip(foreshort, .3, 1) + .5, 0, 1); m = m * (np.clip(Y * 2 + .5, 0, 1) if part else np.clip(.5 - Y * 2, 0, 1)); e = (d - R0) / np.maximum(half, 1)
        ux, uy = X / np.maximum(d, 1), Y / asp / np.maximum(d, 1); nx, ny = ux * co - uy * si, ux * si + uy * co; prof = np.clip(e * np.clip(foreshort, .3, 1), -1, 1); nn = np.stack([nx * prof * 1.7, ny * prof * 1.7], -1).astype(np.float32); tick = np.abs(np.mod(t * 38 / 3.14159, 1) - .5); wear2 = k.noise(18 * s, 3, seed)
        k.img *= (1 - .5 * cv2.GaussianBlur(m, (0, 0), 6 * s) * (1 - m) * part)[..., None]; k.solid(m, nn + k.slope(wear2 * 5, .6), pal, [dict(x=cx, y=cy, c='#ffd9a0', r=300 * s, s=1.05 if not part else .8, z=40 if not part else 95, lo=.05), dict(x=cx - 500 * s, y=cy - 420 * s, c='#8a78ff', r=520 * s, s=.8, z=120)], occ=(.55 + .45 * ss(.03, .09, tick) + (np.abs(prof) > .55) * .3).clip(0, 1), val=wear2); k.glow(k.rim(m, 0, -1, 2.6 * s, seed + 1) * .8, '#ffe2a8', .85); k.glow(m * ss(.3, 0, np.abs(prof)) * ss(.05, .02, np.abs(np.mod(t * 6 / 3.14159, 1) - .5)), '#c8e8ff', 1.1)
    RG = [(R, .93, .5, 17, sd + 60), (R * .93, .27, -.30, 21, sd + 62), (R * .78, .50, 1.05, 12, sd + 64), (R * .56, .36, -1.0, 9, sd + 66)]
    for g in RG: ring(*g, 0)
    d0 = np.hypot(k.x - cx, k.y - cy); k.glow(k.fall(cx, cy, 120 * s) ** 1.5, '#4c8cff', .85); k.glow(k.fall(cx, cy, 44 * s) ** 1.4, '#a8dcff', 1.); k.put(ss(33 * s, 30 * s, d0), hexc('#cfeaff') * np.ones(3, np.float32), ramp(np.clip(1.25 - d0 / (34 * s) + (k.noise(12 * s, 3, sd + 50) - .5) * .5, 0, 1), ['#5cb0ff', '#c8ecff', '#ffffff'])); fl = np.exp(-np.abs(k.x - cx) / (110 * s)) * np.exp(-((k.y - cy) / (2.6 * s)) ** 2) + np.exp(-np.abs(k.y - cy) / (90 * s)) * np.exp(-((k.x - cx) / (2.6 * s)) ** 2); k.glow(fl, '#d8f0ff', .9); k.glow(rays(k, cx, cy, sd + 51, 260 * s, 30 * s, 160 * s) * .7, '#8cbcff', .6)
    for g in RG[::-1]: ring(*g, 1)
    for ang, q, sz in ((2.3, .93, 15), (.5, .78, 10), (-1.0, .56, 8)): # small worlds riding the rings
        g = RG[{.93: 1, .78: 2, .56: 3}[q]]; x, y = g[0] * math.cos(ang), g[0] * g[1] * math.sin(ang); px, py = cx + x * math.cos(g[2]) - y * math.sin(g[2]), cy + x * math.sin(g[2]) + y * math.cos(g[2]); b, bn, _, _ = dome(k, px, py + 90 * s, 1, 1); d = np.hypot(k.x - px, k.y - py); z = np.sqrt(np.clip(1 - (d / (sz * s)) ** 2, .06, 1)); k.solid(np.clip(sz * s - d + .5, 0, 1), np.stack([(k.x - px) / sz / s / z, (k.y - py) / sz / s / z], -1).astype(np.float32), ('#0a0e34', '#3a3c90', '#d8b8ff'), [star(r=320 * s, s=1.5, z=30)])
    # ---- nearer cloud, then our own ledge
    puffs(k, bank(k, hor + 76 * s, 90 * s, 84 * s, sd + 80), CP, (cx, cy), sd + 81, em=.10, gain=(.30, 1.0), reach=470 * s); puffs(k, bank(k, H - 120 * s, 130 * s, 120 * s, sd + 82), ['#080a28', '#181e50', '#3a468a', '#7c8cc8', '#d8e2fc'], (cx, cy), sd + 83, gain=(.22, .85), reach=560 * s)
    near_l = [star(r=720 * s, s=1.1, z=90, lo=.25)]
    if wide: crag(k, [(-20, 470), (60, 480), (120, 540), (210, 560), (240, 640), (330, 690), (350, 770), (440, 830), (470, 920), (-20, 920)], sd + 90, ('#050719', '#121a40', '#4a62a4'), near_l, s, (900, -260), '#a4c8ff'); crag(k, [(2090, 430), (2000, 452), (1950, 530), (1870, 560), (1850, 650), (1760, 700), (1740, 790), (1660, 840), (1640, 920), (2090, 920)], sd + 94, ('#050719', '#121a40', '#4a62a4'), near_l, s, (-700, -260), '#a4c8ff'); sc = [(104, 520, 1.0, 1), (1968, 500, 1.0, -1)]
    else: crag(k, [(-20, 1010), (50, 1030), (90, 1100), (170, 1150), (190, 1240), (270, 1300), (300, 1410), (-20, 1410)], sd + 90, ('#050719', '#121a40', '#4a62a4'), near_l, s, (500, -500), '#a4c8ff'); crag(k, [(920, 960), (850, 1000), (830, 1090), (750, 1140), (740, 1230), (660, 1300), (640, 1410), (920, 1410)], sd + 94, ('#050719', '#121a40', '#4a62a4'), near_l, s, (-300, -500), '#a4c8ff'); sc = [(52, 1024, .85, 1), (858, 996, .85, -1)]
    for x, y, q, f in sc: # a brass telescope on each ledge, aimed at the star
        q *= s; an = math.atan2(cy - y, cx - x); an = max(-1.0, min(-.35, an)) if f > 0 else -math.pi - max(-1.0, min(-.35, -math.pi - an)) ; co, si = math.cos(an), math.sin(an); ox, oy = x, y - 60 * q; Q = lambda u, v: (ox + u * q * co - v * q * si, oy + u * q * si + v * q * co)
        for dx in (-26, 0, 26): k.put(k.poly([(ox - 3 * q, oy), (ox + 3 * q, oy), (x + (dx + 3) * q, y + 30 * q), (x + (dx - 3) * q, y + 30 * q)]), hexc('#1a1430') * np.ones(3, np.float32))
        m = np.clip(k.poly([Q(-52, -9), Q(20, -13), Q(20, 13), Q(-52, 9)]) + k.poly([Q(20, -17), Q(92, -20), Q(92, 20), Q(20, 17)]) + k.poly([Q(-64, -5), Q(-52, -5), Q(-52, 5), Q(-64, 5)]), 0, 1); k.solid(m, k.slope(k.puff(m, 13 * q), 1.6), BR, [star(r=800 * s, s=1.5, z=60), dict(x=x, y=y - 400 * s, c='#a890ff', r=500 * s, s=.7, z=60)]); k.glow(k.rim(m, 0, -1, 3 * q, sd + 98) * .95, '#ffe0a4', .9); g = Q(94, 0); k.glow(k.fall(*g, 9 * q) ** 1.5, '#a8dcff', .9)
    n = 130; e = dots(k, zip(rr.normal(cx, 330 * s, n), rr.normal(cy + 60 * s, 210 * s, n)), .7, 2.1, sd + 99); k.glow(e, '#ffe4b0', .9); k.glow(cv2.GaussianBlur(e, (0, 0), 4 * s) * 3, '#8cb4ff', .7)
    k.detail = np.clip(1.25 * k.blob(cx, cy, R * 1.25, R * 1.25, .35) + 1.1 * k.blob(cx, dy + 30 * s, 300 * s, 190 * s, .4) + .15, 0, 1); vignette(k, cx, .42, .36)
    S = np.clip(k.fall(cx, cy, 300 * s) ** 1.2 * .55 + ss(.35, .9, gal) * .4, 0, 1)[..., None] * hexc('#8cb8ff') + np.clip(cv2.GaussianBlur(k.em.max(-1), (0, 0), 14 * s) * .5, 0, 1)[..., None] * hexc('#b8a4ff')
    return k, np.clip(S, 0, .82), np.arctan2(k.y - cy, k.x - cx) + 1.57 + .35
