"""An original dragon, sculpted in code, posed frame by frame. Nothing here is taken from a model or a picture."""
from sculpt import *
BODY, SKIN, HORN, BELLY, GLOW, FLESH = 0, 1, 2, 3, 4, 5
KIND = {  # the three builds the dragons share
    'brute': dict(girth=1.12, neck=1.0, tail=1.0, wing=1.12, horn=1.35, spike=1.25, mane=1, chev=1, frill=1),
    'drake': dict(girth=.9, neck=1.0, tail=1.05, wing=1.0, horn=1., spike=.85, mane=0, chev=0, frill=0),
    'wyrm': dict(girth=.74, neck=1.35, tail=1.5, wing=.92, horn=1.1, spike=.6, mane=2, chev=0, frill=0),
}
def rotv(v, ax, a): # turn v round ax by a
    ax = nrm(ax); v = np.asarray(v, float); c, s = math.cos(a), math.sin(a); return v * c + np.cross(ax, v) * s + ax[None if v.ndim > 1 else ...] * ((v @ ax)[..., None] if v.ndim > 1 else (v @ ax)) * (1 - c)

def scales(nu, nv, h, seed=0): # overlapping rows of scales
    def f(u, th):
        a = u * nu; r = np.floor(a); fu = a - r; b = th / (2 * np.pi) * nv + .5 * (r % 2); fv = b - np.floor(b) - .5; e = np.clip(1 - (fv * 2) ** 2 - (1 - fu) ** 2 * .55, 0, 1); return h * np.sqrt(e) * (.6 + .4 * fu)
    return f

def head(m, o, f, u, K, jaw, s=1., eye=1., top=0):
    """o: the base of the skull; f: where it looks; u: its up. jaw 0 shut .. 1 wide open. top: drawn to read from straight above."""
    f, u = nrm(f), nrm(u - f * (np.asarray(u) @ f) / (f @ f)); r = np.cross(f, u); at = lambda x, y, z: o + (f * x + r * y + u * z) * s
    Rm = np.stack([f, r, u]) * s
    # upper skull and snout
    n = 90; t = np.linspace(-.55, 2.0, n); C = at(0, 0, 0) + np.stack([t, 0 * t, interp([-.55, 0, .5, 1.1, 1.7, 2.], [.0, .16, .17, .05, .02, -.03], t)], 1) @ Rm
    w = interp([-.55, -.1, .35, .8, 1.3, 1.75, 1.95, 2.], [.34, .50, .56, .40, .30, .30, .20, .03], t); h = interp([-.55, -.1, .35, .8, 1.3, 1.72, 1.95, 2.], [.34, .43, .45, .31, .22, .23, .15, .03], t)
    if top: w = interp([-.55, -.1, .30, .62, .95, 1.35, 1.62, 1.78, 1.95, 2.], [.36, .58, .70, .56, .38, .27, .25, .27, .11, .02], t)
    def skull(uu, th, x, y):
        y = np.where(y < 0, y * .42, y); tt = uu * 2.55 - .55; brow = np.exp(-((tt - .52) / .26) ** 2) * np.exp(-((np.abs(np.cos(th)) - .78) / .2) ** 2) * (np.sin(th) > 0); ridge = np.exp(-(np.cos(th) / .22) ** 2) * (np.sin(th) > 0) * .05 * np.sin(np.clip(tt, 0, 1.6) / 1.6 * np.pi); nos = np.exp(-((tt - 1.72) / .12) ** 2) * np.exp(-((np.abs(np.cos(th)) - .6) / .22) ** 2) * (np.sin(th) > 0) * .1
        q = 1 + brow * .42 + nos; return x * q, y * q + ridge + brow * .10
    m.tube(C, w * s, BODY, 72, ry=h * s, U=np.tile(u, (n, 1)), shape=lambda uu, th, x, y: skull(uu, th, x, y), disp=scales(34, 30, .022 * s))
    # lower jaw swings from the back of the skull
    a = -jaw * .95; jf = f * math.cos(a) + u * math.sin(a); ju = u * math.cos(a) - f * math.sin(a); J = at(.02, 0, -.10); Jm = np.stack([jf, r, ju]) * s
    t2 = np.linspace(-.25, 1.75, 60); C2 = J + np.stack([t2, 0 * t2, -.10 - .06 * np.sin(np.clip(t2, 0, 1.7) * 1.8)], 1) @ Jm; w2 = interp([-.25, .2, .8, 1.4, 1.65, 1.75], [.30, .42, .29, .22, .15, .02], t2); h2 = interp([-.25, .2, .8, 1.4, 1.65, 1.75], [.18, .20, .13, .11, .08, .02], t2)
    if top: w2 = interp([-.25, .1, .5, 1.0, 1.4, 1.68, 1.75], [.34, .60, .46, .30, .24, .17, .02], t2)
    m.tube(C2, w2 * s, BODY, 48, ry=h2 * s, U=np.tile(ju, (60, 1)), shape=lambda uu, th, x, y: (x, np.where(y > 0, y * .35, y)), disp=scales(26, 22, .018 * s))
    # mouth: flesh, a lit throat, a tongue
    if jaw > .06:
        t3 = np.linspace(.0, 1.5, 24); Cu = at(0, 0, 0) + np.stack([t3, 0 * t3, 0 * t3 + .02 - .03 * t3], 1) @ Rm; m.tube(Cu, interp([0, .6, 1.5], [.38, .30, .2], t3) * s, FLESH, 24, ry=np.full(24, .09 * s), U=np.tile(u, (24, 1)), em=np.clip(1.1 - t3, 0, 1)[:, None] * jaw * .9)
        Cl = J + np.stack([t3, 0 * t3, 0 * t3 - .05], 1) @ Jm; m.tube(Cl, interp([0, .6, 1.5], [.34, .26, .16], t3) * s, FLESH, 24, ry=np.full(24, .07 * s), U=np.tile(ju, (24, 1)), em=np.clip(1.0 - t3, 0, 1)[:, None] * jaw * .8)
        T = J + np.stack([np.linspace(.1, 1.45, 20), 0 * t3[:20], .06 + .16 * np.sin(np.linspace(0, 1, 20) * 3.) * jaw], 1) @ Jm; m.tube(T, interp([0, .7, 1], [.13, .10, .01], np.linspace(0, 1, 20)) * s, FLESH, 14, ry=np.full(20, .045 * s), U=np.tile(ju, (20, 1)), em=.25)
        bk = at(.12, 0, -.10) - (u * .0); m.ball(bk + (jf + f) * .08 * s, np.array([.30, .30, .30]) * s * (.5 + .5 * jaw), GLOW, em=1.)
    # teeth
    for sd in (-1, 1):
        for i, (x, L) in enumerate([(.55, .13), (.75, .15), (.95, .13), (1.13, .17), (1.32, .15), (1.5, .24), (1.68, .22), (1.84, .13)]):
            wy = np.interp(x, t, w) * .86; p = at(x, sd * wy, -.03); m.cone(p + u * .05 * s, p - u * L * s * (1 - .5 * top) + (f * .03 + r * sd * L * .95 * top) * s, (.042 + .02 * top) * s, HORN, n=6, seg=7)
        for x, L in [(.5, .11), (.72, .12), (.93, .15), (1.12, .13), (1.3, .19), (1.48, .2), (1.6, .13)]:
            wy = np.interp(x, t2, w2) * .84; p = J + (jf * x + r * sd * wy + ju * -.06) * s; m.cone(p - ju * .05 * s, p + ju * L * s + jf * .02 * s, .036 * s, HORN, n=6, seg=7)
        # great horns, sweeping back and then up; a second pair; cheek spikes; brow
        H = K['horn']; b = at(-.05, sd * .30, .34); m.cone(b, b + (-f * 1.55 * H + r * sd * .62 * H + u * .55 * H) * s, .17 * s * (.7 + .3 * H), HORN, bend=(-u * .0 + r * sd * .22 - f * .1 - u * .24) * s * H, n=26, seg=16, pw=.8, ridg=7)
        b = at(-.22, sd * .42, .12); m.cone(b, b + (-f * .95 + r * sd * .5 - u * .02) * s * H, .11 * s, HORN, bend=(r * sd * .1 - u * .1) * s, n=16, seg=12, pw=.85, ridg=4)
        b = at(-.12, sd * .44, -.10); m.cone(b, b + (-f * .62 + r * sd * .34 - u * .26) * s, .085 * s, HORN, n=12, seg=10)
        b = at(.36, sd * .43, .33); m.cone(b, b + (-f * .34 + r * sd * .20 + u * .22) * s * (1 + .7 * top), (.09 + .05 * top) * s, HORN if top else BODY, n=10, seg=10)
        if top: b = at(.70, sd * .46, .44); m.ball(b, np.array([.24, .11, .12]) * s, GLOW, em=3. * eye); m.cone(at(1.04, sd * .28, .40), at(.16, sd * .60, .62), .10 * s, BODY, n=10, seg=10); m.cone(at(1.02, sd * .46, .24), at(.34, sd * .74, .34), .07 * s, BODY, n=10, seg=8); b = at(1.72, sd * .15, .235); m.ball(b, np.array([.11, .06, .05]) * s, GLOW, em=.9 * eye)
        b = J + (jf * .25 + r * sd * .36 - ju * .16) * s; m.cone(b, b + (-jf * .42 + r * sd * .2 - ju * .22) * s, .07 * s, HORN, n=10, seg=9)
        m.cone(J + (jf * 1.5 - ju * .14 + r * sd * .06) * s, J + (jf * 1.38 - ju * .42 + r * sd * .08) * s, .05 * s, HORN, n=8, seg=8)
        e = at(.60, sd * .435, .215); m.ball(e, np.array([.115, .115, .115]) * s, GLOW, em=1.6 * eye)
    for i in range(5): x = .95 - i * .3; b = at(x, 0, .16 + .12 * math.sin(min(1, max(0, 1 - x)) * 2.2) + .12); m.cone(b, b + (-f * .26 + u * (.17 + .035 * i)) * s * (.7 + .4 * K['spike']), .07 * s, HORN, n=8, seg=8, flat=1.6)
    if top:
        for i, x in enumerate((1.52, 1.24, .98, .66, .30)): b = at(x, 0, np.interp(x, t, h) * .9 + np.interp(x, [-.55, 0, .5, 1.1, 1.7, 2.], [.0, .16, .17, .05, .02, -.03])); q = (.62, .36, .42, .62, .78)[i]; m.cone(b + f * .08 * s, b + (-f * .40 * q + u * (.22 if i else .46) * q) * s, .13 * q * s, HORN, n=9, seg=8, flat=.6)
    if K['frill']: # a fan of spines with skin between them, behind the jaw
        for sd in (-1, 1):
            tip = [at(-.35, sd * .36, .30 - i * .2) + (-f * (1.0 - .08 * abs(i - 1.5)) + r * sd * (.55 + .1 * i) + u * (.45 - .34 * i)) * .95 * s for i in range(4)]; rt = [at(-.32, sd * .38, .26 - i * .13) for i in range(4)]
            for i in range(4): m.cone(rt[i], tip[i], .035 * s, HORN, n=12, seg=7)
            for i in range(3):
                q, g = np.meshgrid(np.linspace(0, 1, 14), np.linspace(0, 1, 14), indexing='ij'); q2 = q * (1 - .28 * np.sin(np.pi * g)); A = rt[i] + (tip[i] - rt[i]) * q2[..., None]; B = rt[i + 1] + (tip[i + 1] - rt[i + 1]) * q2[..., None]; m.grid(A + (B - A) * g[..., None], SKIN, q, g, two=1.)

def wing(m, sh, fwd, up, side, K, lift, fold, wave=0., s=1., curl=.0, body=None):
    """sh: shoulder. lift: how far the wing is raised (radians). fold: 0 spread, 1 tucked. side: outward, along with its sign baked in."""
    f, u, r = nrm(fwd), nrm(up), nrm(side); S = K['wing'] * s
    ax = f; out = r * math.cos(lift) + u * math.sin(lift); nor = u * math.cos(lift) - r * math.sin(lift)
    l2 = lift + wave; out2 = r * math.cos(l2) + u * math.sin(l2); nor2 = u * math.cos(l2) - r * math.sin(l2)
    D = lambda a, o: o * math.cos(a) + f * math.sin(a) # a: angle forward from straight out
    el = sh + D(-.35 - .5 * fold, out) * 1.5 * S; wr = el + D(.62 + .35 * fold, out2) * (2.35 - .3 * fold) * S + nor2 * .1 * S
    ang = [.12, -.42, -.92, -1.42]; L = [4.9, 4.7, 4.1, 3.3]; tipz = []
    ang = [a * (1 - fold) + (-1.25 - .12 * i) * fold for i, a in enumerate(ang)]
    F = []
    n = 46
    for a, l in zip(ang, L):
        d = D(a, out2); t = np.linspace(0, 1, n)[:, None]; back = D(a - 1.57, out2); F.append(wr + d * l * S * t + back * (.55 * S * (t ** 2) * (1 - fold)) - nor2 * ((.75 + curl) * S * t ** 2 * (l / 4.9)))
    hip = body if body is not None else sh - f * 2.4 * S * .9 - u * .15
    # the membrane panels: sagging cloth between bones, scalloped at the edge
    def panel(A, B, sc, bil, x0=0.):
        g = np.linspace(0, 1, 34)[None]; q = np.linspace(0, 1, n)[:, None]; e = 1 - sc * np.sin(np.pi * g) ** .8; qq = q * e; i = np.clip(qq * (n - 1), 0, n - 1.001); j = i.astype(int); fr = (i - j)[..., None]; PA = A[j] * (1 - fr) + A[np.minimum(j + 1, n - 1)] * fr; PB = B[j] * (1 - fr) + B[np.minimum(j + 1, n - 1)] * fr
        P = PA + (PB - PA) * g[..., None] + nor2 * (np.sin(np.pi * g) * qq ** .8 * bil * S)[..., None]; m.grid(P, SKIN, qq, g * np.ones_like(q), two=1.)
    for i in range(3): panel(F[i], F[i + 1], .16 + .03 * i, .34)
    t = np.linspace(0, 1, n)[:, None]; inner = el + (hip - el) * t * 1.0 # last finger to the flank
    inner = spline(np.stack([wr, el * .55 + hip * .45 - nor * .1, hip]), n) if False else wr + (hip - wr) * t + (el - wr) * (np.sin(np.pi * t) * .35); panel(F[3], inner, .22, .42)
    # the small sail ahead of the arm
    q, g = np.meshgrid(np.linspace(0, 1, 20), np.linspace(0, 1, 12), indexing='ij'); A1 = sh + f * .55 * S; Ps = (A1 + (wr - A1) * q[..., None]) * (1 - g[..., None]) + (np.where(q[..., None] < .45, sh + (el - sh) * (q[..., None] / .45), el + (wr - el) * ((q[..., None] - .45) / .55))) * g[..., None] ; m.grid(Ps, SKIN, q * .5, g, two=1.)
    # bones over the membrane
    arm = spline(np.stack([sh - r * .25, sh + (el - sh) * .5 + nor * .1, el, el + (wr - el) * .5 + nor2 * .06, wr]), 50); m.tube(arm, interp([0, .18, .45, .6, .95, 1], [.42, .36, .21, .23, .15, .17], np.linspace(0, 1, 50)) * s, BODY, 24, disp=scales(30, 14, .022 * s))
    for i, c in enumerate(F): m.tube(c - 0, interp([0, .1, .5, 1], [.125, .095, .06, .012], np.linspace(0, 1, n)) * S, BODY if i else BODY, 12, disp=lambda uu, th: .014 * S * (np.abs(np.sin(uu * 9.4)) > .985))
    m.cone(wr, wr + (f * .85 + out2 * .1 + nor2 * .22) * S * .8, .11 * S, HORN, bend=(out2 * .16) * S, n=12, seg=10)
    m.cone(el, el + (-f * .5 + nor * .15) * S * .6, .1 * S, HORN, n=8, seg=8)
    for c in F: m.cone(c[-2], c[-1] + (c[-1] - c[-4]) * 1.2, .035 * S, HORN, n=6, seg=6)
    return wr

def leg(m, a, b, c, d, r0, s, claws, fdir, up):
    P = spline(np.stack([a, b, c]), 40); m.tube(P, interp([0, .25, .5, .8, 1], [r0, r0 * .92, r0 * .55, r0 * .42, r0 * .36], np.linspace(0, 1, 40)), BODY, 28, disp=scales(20, 14, .028 * s)); m.ball(c, np.full(3, r0 * .42), BODY); fd = nrm(fdir); sd = nrm(np.cross(fd, up))
    for i in range(-1, 3 if claws > 3 else 2):
        k = nrm(fd + sd * i * .55); e = c + k * .42 * s; m.tube(np.linspace(c, e, 8), np.linspace(r0 * .30, r0 * .20, 8), BODY, 12); m.cone(e - k * .04, e + (k * .42 - nrm(up) * .22) * s, r0 * .22, HORN, bend=nrm(up) * .08 * s, n=10, seg=9)
    k = -fd; m.cone(c, c + (k * .4 - nrm(up) * .15) * s, r0 * .2, HORN, n=8, seg=8)

def torso(m, S, R, K, ry=None): # one continuous skin from tail tip to skull with belly plates below
    n = len(S); T, U, Sd = frames(S); d1, d2 = scales(150, 34, .040), scales(70, 1, .05)
    def disp(u, th):
        k = R[:, None] / 1.0; q = np.sin(th); belly = sst(-.55, -.80, q); mus = .06 * np.sin(u * 26) * np.exp(-((q - .1) / .5) ** 2); return (d1(u, th) * (1 - belly) + belly * .06 * (1 - ((u * 88) % 1)) ** .7 * 1.2) * np.clip(k, .12, 1.2) + mus * k * .5
    seg = 84; m.tube(S, R, BODY, seg, ry=R * 1.06 if ry is None else ry, disp=disp)
    m.a[-1][:, 0] = np.where((np.sin(m.a[-1][:, 2] * 2 * np.pi) < -.66), BELLY, BODY); return T, U, Sd

def spikes(m, S, R, U, T, K, i0, i1, step, hgt, prof=None):
    for i in range(i0, i1, step):
        k = (i - i0) / max(1, i1 - i0); h = hgt * (.45 + .55 * math.sin(math.pi * min(1, .15 + k * .8))) * K['spike'] if prof is None else prof(k) * hgt * K['spike']; b = S[i] + U[i] * R[i] * .92; m.cone(b, b + (U[i] * 1. - T[i] * .85) * h, max(.05, h * .26), HORN, bend=(-T[i] * .0 + U[i] * .12) * h, n=10, seg=8, flat=.45, up0=np.cross(U[i], T[i]))

def mane(m, S, R, U, T, Sd, K, i0, i1, s=1.):
    rr = np.random.default_rng(3); n = 90 if K['mane'] == 1 else 150
    for q in range(n):
        i = int(lerp(i0, i1, rr.random())); a = rr.uniform(-.35, math.pi + .35); d = U[i] * math.sin(a) + Sd[i] * math.cos(a); L = rr.uniform(.5, 1.05) * s * (1.0 if K['mane'] == 1 else 1.25); b = S[i] + d * R[i] * .9; m.cone(b, b + d * L * .55 - T[i] * L * .95, .075 * s, HORN, bend=d * L * .18, n=9, seg=6, flat=.6)
    
def flight(kind, ph, dive=0.): # flying straight ahead along +x; ph 0..1 through one wing beat
    K = KIND[kind]; m = Mesh(); w = 2 * np.pi * ph; bob = math.sin(w) * .22; tl = K['tail']; nl = K['neck']; G = K['girth']
    x = np.array([-9.2 * tl, -7 * tl, -4.6 * tl, -2.4, -.6, 1.1, 2.3, 2.3 + 1.1 * nl, 2.3 + 2.2 * nl, 2.3 + 3.0 * nl]); yy = np.array([math.sin(w * 1 + 3.9) * 1.15, math.sin(w + 3.0) * .8, math.sin(w + 2.) * .42, math.sin(w + 1.) * .12, 0, 0, 0, math.sin(w) * .05, math.sin(w) * .1, math.sin(w) * .12]); zz = np.array([.1, .0, -.05, 0, bob * .6, bob, bob + .1, bob + .25, bob * .7 + .3, bob * .5 + .2])
    S = spline(np.stack([x, yy, zz], 1), 420); t = np.linspace(0, 1, 420); R = interp([0, .12, .26, .36, .47, .57, .67, .78, .9, 1], np.array([.03, .18, .40, .80, .80, 1.18, .86, .56, .46, .48]), t) * G; T, U, Sd = torso(m, S, R, K)
    spikes(m, S, R, U, T, K, 14, 372, 11, .62)
    if K['mane']: mane(m, S, R, U, T, Sd, K, 285, 408)
    e = S[0]; d = T[0]; [m.cone(e + d * .5, e - d * 1.1 + np.cross(d, V(0, 0, 1)) * q * .7, .16, HORN, bend=np.cross(d, V(0, 0, 1)) * q * .35, n=12, seg=8, flat=.4) for q in (-1, 1)]; m.cone(e + d * .4, e - d * 1.4, .15, HORN, n=12, seg=8, flat=.5)
    ls = math.sin(w); lift = .30 + .80 * ls; wv = .55 * math.cos(w) - .1; fold = max(0, -math.cos(w)) * .28; i = 240; sh0 = S[i]
    lift, wv, fold = lerp(lift, .50, dive), lerp(wv, -.35, dive), lerp(fold, .80, dive)
    for sd in (-1, 1):
        wing(m, sh0 + V(.35, sd * .72 * G, .42 * G), V(1, 0, 0), V(0, 0, 1), V(0, sd, 0), K, lift, fold, wv, s=1.22, body=S[150] + V(0, sd * .45 * G, .1))
        a = S[226] + V(0, sd * .62 * G, -.35); leg(m, a, a + V(-.7, sd * .35, -.55), a + V(-1.35, sd * .18, -.55), 0, .34 * G, .8, 3, V(-1, 0, -.2), V(0, 0, 1))
        a = S[158] + V(0, sd * .45 * G, -.2); leg(m, a, a + V(-.6, sd * .5, -.35), a + V(-1.7, sd * .3, -.3), 0, .42 * G, .9, 3, V(-1, 0, -.1), V(0, 0, 1))
    head(m, S[-1] + T[-1] * .25, T[-1] + V(0, 0, -.05), V(0, 0, 1), K, .34 + .1 * math.sin(w) + .3 * dive, 1.62 * (.94 + .06 * G), top=1); return m, K

def roar(kind, t, yaw=-.52): # dropping in, talons first: t 0 = wings drawn up and back, head tucked; 1 = wings flung wide, neck out, jaws open
    K = KIND[kind]; m = Mesh(); G = K['girth']; a = sst(0, .7, t); b = sst(.22, .85, t); over = math.sin(min(1, max(0, (t - .5) / .5)) * math.pi) * .10
    # y runs toward the viewer (-y), z up
    sw = lerp(-.25, .25, a); tl = K['tail']; nk = K['neck']
    pts = np.array([[4.6 * tl, 1.0, -1.7 + sw], [4.1 * tl, .7, -3.0], [2.7, .9, -3.9 - .1 * b], [1.15, 1.25, -3.3], [.3, 1.05, -1.75], [0, .45, -.2], [0, -.05, 1.15], [-.02, .12 + .15 * b, 1.15 + 1.1 * nk], [.0, .30 - .55 * b, 1.2 + (1.75 + .15 * a) * nk], [.0, -.35 - 1.05 * b * nk, 1.25 + (1.95 + .15 * a) * nk]])
    S = spline(pts, 420); u = np.linspace(0, 1, 420); R = interp([0, .12, .25, .36, .46, .57, .67, .78, .9, 1], np.array([.04, .16, .38, .74, .80, 1.24, .98, .70, .58, .56]), u) * G; n = 420; Tn = nrm(np.gradient(S, axis=0)); Ub = np.zeros_like(S)
    for i in range(n): k = sst(60, 190, i); q = V(0, .15, 1.) * (1 - k) + V(0, 1, .25) * k if i < 100 else V(0, 1, .3); q = q - Tn[i] * (q @ Tn[i]); Ub[i] = nrm(q)
    for _ in range(160): Ub[1:-1] = nrm(Ub[:-2] + Ub[1:-1] * 2 + Ub[2:])
    Ub = nrm(Ub - Tn * (Ub * Tn).sum(-1, keepdims=True)); Sd = np.cross(Ub, Tn); d1 = scales(150, 34, .05); rn = R[:, None]
    def disp(uu, th): q = np.sin(th); belly = sst(-.42, -.62, q); return (d1(uu, th) * (1 - belly) + belly * .10 * (1 - ((uu * 80) % 1)) ** .7) * np.clip(rn, .12, 1.2) + rn * (.07 * np.sin(uu * 34) * np.exp(-((q + .05) / .35) ** 2) + .10 * np.exp(-((uu - .57) / .05) ** 2) * np.exp(-((np.abs(np.cos(th)) - .55) / .3) ** 2) * (q < -.2))
    m.tube(S, R, BODY, 96, ry=R * 1.06, U=Ub, disp=disp); sn = np.sin(m.a[-1][:, 2] * 2 * np.pi); m.a[-1][:, 0] = np.where(sn < -.52, BELLY, BODY); spikes(m, S, R, Ub, Tn, K, 10, 402, 12, .72)
    if K['mane']: mane(m, S, R, Ub, Tn, Sd, K, 288, 404, 1.1)
    d = -Tn[0]; sdv = Sd[0]; [m.cone(S[3], S[0] + d * 1.3 + sdv * q, .15, HORN, bend=sdv * q * .35, n=12, seg=8, flat=.4) for q in (-.8, .8)]; m.cone(S[3], S[0] + d * 1.7, .15, HORN, n=12, seg=8, flat=.5)
    sh0 = S[258]; ax = Tn[250]; bk = Ub[250]
    for sd in (-1, 1):
        tilt = lerp(.95, .46 + over, a); fold = lerp(.62, .0, a); lift = lerp(.75, -.02, a); out = V(sd, .0, 0); f2 = ax * math.cos(tilt) - out * math.sin(tilt); o2 = out * math.cos(tilt) + ax * math.sin(tilt)
        wing(m, sh0 + V(sd * .60 * G, 0, .1) + bk * .45 * G, f2, bk, o2, K, lift, fold, lerp(.3, -.12, a), s=1.12, curl=-.1, body=S[165] + V(sd * .45 * G, .3, 0))
        c = S[262] + V(sd * .74 * G, -.32, -.1); el = c + V(sd * .75, .05 - .3 * b, -.75); hd = el + V(sd * .12, -1.15, .10 + .25 * b); leg(m, c, el, hd, 0, .36 * G, 1.0, 4, V(sd * .2, -1, -.05), V(0, .1, 1))
        c = S[170] + V(sd * .50 * G, -.15, .0); el = c + V(sd * .62, -1.25, -.15); hd = el + V(sd * .12, -.15 - .5 * b, -1.35 + .25 * b); leg(m, c, el, hd, 0, .50 * G, 1.15, 4, V(sd * .15, -1, -.35), V(0, -.3, 1))
    hy = lerp(.1, -.18, b); hf = V(hy, -1, -.62 + .52 * b); head(m, S[-1] + nrm(hf) * .22, hf, V(0, .4, 1), K, .10 + .9 * b, 1.92)
    c, q = math.cos(yaw), math.sin(yaw); Rz = np.array([[c, -q, 0], [q, c, 0], [0, 0, 1]]); m.v = [x @ Rz.T for x in m.v]; m.n = [x @ Rz.T for x in m.n]; return m, K
