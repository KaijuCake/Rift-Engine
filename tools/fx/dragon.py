"""An original dragon, sculpted in code, posed frame by frame. Nothing here is taken from a model or a picture."""
from sculpt import *
BODY, SKIN, HORN, BELLY, GLOW, FLESH = 0, 1, 2, 3, 4, 5
BASE = dict(girth=1., neck=1., tail=1., wing=1., horn=1., hao=1., spike=.8, mane=None, mlen=1., frill=0, horns='sweep', wings='bat', tips=0., veins=None, plates=0, end='fork', halo=0, ribbon=0, snout=1., wide=1., hmat=0, mask=0, beak=0, ears=0, legs=1, run=0, wave=0., eyes=1., nose=1, teeth=1, hs=1.)
def _k(**q): return {**BASE, **q}
# one build for every Dragon card. Each takes its element, its colors and its kind of horns, mane and wings from what its card (and, for the Elder, the model on the table) shows, in shapes of our own
KIND = {
    'elder': _k(girth=1.1, wing=1.14, horn=1.25, hao=.42, spike=.8, mane='plates', mlen=1.25, horns='fore', tips=.9, end='fork', snout=.92, wide=1.1),
    'scorcher': _k(girth=.9, wing=1.05, horn=.85, spike=1.05, horns='crown', hao=.55, frill=0, end='blade'),
    'firebrand': _k(girth=1.02, wing=1.05, horn=1., spike=.3, mane='shag', horns='low', wings='feather', hmat=2, end='tuft', wide=1.12, snout=.8, veins='ember'),
    'kadregrin': _k(girth=1.14, wing=.95, horn=1.3, spike=.9, mane='flame', mlen=1.3, horns='curl', hao=.75, end='blade', wide=1.05),
    'whiteflame': _k(girth=.90, neck=1.5, tail=1.28, horn=1.2, spike=0, mane='flame', mlen=1.1, horns='crest', wings='fin', end='fin', snout=.75, legs=0, wave=1., veins='lines', teeth=0),
    'dune': _k(girth=1., wing=.95, horn=1.15, spike=.7, horns='nose', hao=.8, wings='fan', end='none', wide=1.3, snout=.9, hmat=2, plates=.5),
    'mountain': _k(girth=1.3, wing=.92, horn=1.1, spike=.5, horns='low', hao=.6, plates=1.3, end='club', wide=1.2, snout=.85),
    'mindsplitter': _k(girth=.86, neck=1.5, tail=1.22, horn=1.2, spike=0, mane='fringe', mlen=1.1, horns='swirl', hao=.9, wings='fin', end='fin', snout=.7, legs=0, wave=1., veins='lines', teeth=0),
    'harnessed': _k(girth=1.24, wing=1.25, horn=.6, hao=.7, spike=.3, horns='low', wings='bat', plates=.55, end='none', snout=.72, wide=1.2, beak=1),
    'fae': _k(girth=.8, neck=1.3, wing=1.02, horn=0, spike=0, horns='ears', wings='petal', end='leaf', snout=.72, wide=.95, teeth=0, eyes=1.25, hs=1.05),
    'empyrean': _k(girth=.84, neck=1.35, tail=1.35, horn=1.15, spike=.8, mane='spines', mlen=1.2, horns='whisk', wings='fin', end='tuft', legs=0, wave=1.15, snout=1.1),
    'seraphic': _k(girth=.9, neck=1.1, wing=1.02, horn=0, spike=0, mane='plume', mlen=1.25, horns='none', wings='feather', end='tuft', mask=1, hmat=2, teeth=0, snout=.8),
    'drakehound': _k(girth=1.05, tail=.8, horn=.6, hao=.7, spike=1.15, horns='crest', wings='none', end='none', run=1, snout=.8, hmat=2, wide=1.05),
    'grimwyrm': _k(girth=.74, neck=1.2, wing=1.05, horn=1.1, hao=.35, spike=1.5, mane='thorns', mlen=1.2, horns='crown', tips=.5, end='blade', veins='ember', snout=1.1),
    'direwing': _k(girth=1.06, wing=1.18, horn=1.1, hao=.6, spike=1., horns='low', hmat=2, plates=.4, end='blade', wide=1.15, snout=1.08, frill=1),
    'inviolus': _k(girth=.80, neck=1.3, tail=1.38, horn=1.1, spike=0, mane='flame', mlen=.9, horns='crest', hao=1., wings='none', end='fin', legs=0, wave=1.2, ribbon=1, veins='ember'),
    'gemdragon': _k(girth=.92, neck=1.25, wing=1.1, horn=1.1, spike=.5, mane='fluff', mlen=.8, horns='crystal', wings='feather', end='tuft', teeth=0, snout=.78, plates=-.5, hs=.95),
    'eclipse': _k(girth=.88, neck=1.4, tail=1.28, horn=.9, spike=.5, horns='crown', hao=.9, wings='fin', end='fin', legs=0, wave=1., veins='lines', halo=1, snout=.85),
    'cloud': _k(girth=.74, neck=.85, tail=1.2, wing=1.12, horn=1., hao=.5, spike=0, mane='fluff', mlen=1.7, horns='ram', wings='fan', end='tuft', hmat=2, snout=.95),
    'corrupted': _k(girth=1.12, wing=1.1, horn=1.2, hao=.3, spike=1.5, mane='flame', mlen=1., horns='sweep', tips=.7, end='blade', veins='ember', wide=1.08),
    'ocean': _k(girth=.9, neck=1.1, tail=1.25, wing=1.05, horn=1.05, spike=.5, mane=None, horns='low', wings='fan', end='fin', frill=1, snout=.95),
}
def rotv(v, ax, a): # turn v round ax by a
    ax = nrm(ax); v = np.asarray(v, float); c, s = math.cos(a), math.sin(a); return v * c + np.cross(ax, v) * s + ax[None if v.ndim > 1 else ...] * ((v @ ax)[..., None] if v.ndim > 1 else (v @ ax)) * (1 - c)

def scales(nu, nv, h, seed=0): # overlapping rows of scales
    def f(u, th):
        a = u * nu; r = np.floor(a); fu = a - r; b = th / (2 * np.pi) * nv + .5 * (r % 2); fv = b - np.floor(b) - .5; e = np.clip(1 - (fv * 2) ** 2 - (1 - fu) ** 2 * .55, 0, 1); return h * np.sqrt(e) * (.6 + .4 * fu)
    return f

def leaf(m, b, d, up, L, W, mat, curve=0., em=0., ao=1., pk=.42, cup=.12, n=12, c=7, side=0.): # a feather, petal, plate or fin: d the way it points, up its upper face
    d, up = nrm(d), np.asarray(up, float); up = nrm(up - d * (up @ d)); sd = np.cross(d, up); t = np.linspace(0, 1, n)[:, None]; g = np.linspace(-1, 1, c)[None]; w = W * np.clip((t / pk) ** .55 * (t < pk) + (1 - np.clip((t - pk) / (1 - pk), 0, 1) ** 1.7) * (t >= pk), 0, 1)
    P = np.asarray(b, float) + (d * (L * t)[..., None]) + sd * (w * g + side * L * t * t)[..., None] + up * (curve * L * t * t - cup * w * g * g + .03 * W * (1 - np.abs(g)))[..., None]
    m.grid(P, mat, t * np.ones_like(g), (g + 1) / 2 * np.ones_like(t), em=em if np.isscalar(em) else np.asarray(em)[:, None], ao=ao * (.62 + .38 * t) * (1 - .18 * np.exp(-(g / .16) ** 2)), two=1. if mat == SKIN else 0.)
def rope(m, P, r, mat, n=30, seg=14, flat=1., em=0., ao=1., ridg=0, tip=.02, pw=.8): # a horn that follows a drawn curve
    C = spline(P, n); t = np.linspace(0, 1, n); R = r * ((1 - t) ** pw + tip); R = R * (1 + .12 * np.abs(np.sin(t * np.pi * ridg))) if ridg else R; m.tube(C, R, mat, seg, ry=R * flat, em=em, ao=ao)
def head(m, o, f, u, K, jaw, s=1., eye=1., top=0): # noqa
    """o: the base of the skull; f: where it looks; u: its up. jaw 0 shut .. 1 wide open. top: drawn to read from straight above."""
    eye = eye * K['eyes']; f, u = nrm(f), nrm(u - f * (np.asarray(u) @ f) / (f @ f)); r = np.cross(f, u); s = s * K['hs']; qs, qw = K['snout'], K['wide']; sx = lambda x: np.where(np.asarray(x) > .5, .5 + (np.asarray(x) - .5) * qs, x); at = lambda x, y, z: o + (f * float(sx(x)) + r * y * qw + u * z) * s; HM = K['hmat']; em0 = .55 * K['mask']; ho = K['hao']
    Rm = np.stack([f, r, u]) * s
    # upper skull and snout
    n = 90; t = np.linspace(-.55, 2.0, n); C = at(0, 0, 0) + np.stack([sx(t), 0 * t, interp([-.55, 0, .5, 1.1, 1.7, 2.], [.0, .16, .17, .05, .02, -.03], t)], 1) @ Rm
    w = interp([-.55, -.1, .35, .8, 1.3, 1.75, 1.95, 2.], [.34, .50, .56, .40, .30, .30, .20, .03], t); h = interp([-.55, -.1, .35, .8, 1.3, 1.72, 1.95, 2.], [.34, .43, .45, .31, .22, .23, .15, .03], t)
    if top: w = interp([-.55, -.1, .30, .62, .95, 1.35, 1.62, 1.78, 1.95, 2.], [.36, .58, .70, .56, .38, .27, .25, .27, .11, .02], t)
    w = w * qw
    def skull(uu, th, x, y):
        y = np.where(y < 0, y * .42, y); tt = uu * 2.55 - .55; brow = np.exp(-((tt - .52) / .26) ** 2) * np.exp(-((np.abs(np.cos(th)) - .78) / .2) ** 2) * (np.sin(th) > 0); ridge = np.exp(-(np.cos(th) / .22) ** 2) * (np.sin(th) > 0) * .05 * np.sin(np.clip(tt, 0, 1.6) / 1.6 * np.pi); nos = np.exp(-((tt - 1.72) / .12) ** 2) * np.exp(-((np.abs(np.cos(th)) - .6) / .22) ** 2) * (np.sin(th) > 0) * .1
        q = 1 + brow * .42 + nos; return x * q, y * q + ridge + brow * .10
    m.tube(C, w * s, HM, 72, em=em0, ry=h * s, U=np.tile(u, (n, 1)), shape=lambda uu, th, x, y: skull(uu, th, x, y), disp=scales(34, 30, .022 * s))
    # lower jaw swings from the back of the skull
    a = -jaw * .95; jf = f * math.cos(a) + u * math.sin(a); ju = u * math.cos(a) - f * math.sin(a); J = at(.02, 0, -.10); Jm = np.stack([jf, r, ju]) * s
    t2 = np.linspace(-.25, 1.75, 60); C2 = J + np.stack([sx(t2), 0 * t2, -.10 - .06 * np.sin(np.clip(t2, 0, 1.7) * 1.8)], 1) @ Jm; w2 = interp([-.25, .2, .8, 1.4, 1.65, 1.75], [.30, .42, .29, .22, .15, .02], t2); h2 = interp([-.25, .2, .8, 1.4, 1.65, 1.75], [.18, .20, .13, .11, .08, .02], t2)
    if top: w2 = interp([-.25, .1, .5, 1.0, 1.4, 1.68, 1.75], [.34, .60, .46, .30, .24, .17, .02], t2)
    w2 = w2 * qw; m.tube(C2, w2 * s, HM, 48, em=em0, ry=h2 * s, U=np.tile(ju, (60, 1)), shape=lambda uu, th, x, y: (x, np.where(y > 0, y * .35, y)), disp=scales(26, 22, .018 * s))
    # mouth: flesh, a lit throat, a tongue
    if jaw > .06:
        t3 = np.linspace(.0, 1.5, 24); Cu = at(0, 0, 0) + np.stack([sx(t3), 0 * t3, 0 * t3 + .02 - .03 * t3], 1) @ Rm; m.tube(Cu, interp([0, .6, 1.5], [.38, .30, .2], t3) * s, FLESH, 24, ry=np.full(24, .09 * s), U=np.tile(u, (24, 1)), em=np.clip(1.1 - t3, 0, 1)[:, None] * jaw * .55)
        Cl = J + np.stack([sx(t3), 0 * t3, 0 * t3 - .05], 1) @ Jm; m.tube(Cl, interp([0, .6, 1.5], [.34, .26, .16], t3) * s, FLESH, 24, ry=np.full(24, .07 * s), U=np.tile(ju, (24, 1)), em=np.clip(1.0 - t3, 0, 1)[:, None] * jaw * .5)
        T = J + np.stack([sx(np.linspace(.1, 1.45, 20)), 0 * t3[:20], .06 + .16 * np.sin(np.linspace(0, 1, 20) * 3.) * jaw], 1) @ Jm; m.tube(T, interp([0, .7, 1], [.13, .10, .01], np.linspace(0, 1, 20)) * s, FLESH, 14, ry=np.full(20, .045 * s), U=np.tile(ju, (20, 1)), em=.25)
        bk = at(.12, 0, -.10) - (u * .0); m.ball(bk + (jf + f) * .08 * s, np.array([.30, .30, .30]) * s * (.42 + .42 * jaw), GLOW, em=.72); m.jaw = at(1.0, 0, -.35)
    # teeth
    for sd in (-1, 1):
        for i, (x, L) in enumerate([] if not K['teeth'] else [(.55, .13), (.75, .15), (.95, .13), (1.13, .17), (1.32, .15), (1.5, .24), (1.68, .22), (1.84, .13)]):
            wy = np.interp(x, t, w) * .86; p = at(x, sd * wy, -.03); m.cone(p + u * .05 * s, p - u * L * s * (1 - .5 * top) + (f * .03 + r * sd * L * .95 * top) * s, (.042 + .02 * top) * s, HORN, n=6, seg=7)
        for x, L in [] if not K['teeth'] else [(.5, .11), (.72, .12), (.93, .15), (1.12, .13), (1.3, .19), (1.48, .2), (1.6, .13)]:
            wy = np.interp(x, t2, w2) * .84; p = J + (jf * float(sx(x)) + r * sd * wy + ju * -.06) * s; m.cone(p - ju * .05 * s, p + ju * L * s + jf * .02 * s, .036 * s, HORN, n=6, seg=7)
        H = K['horn']; hk = K['horns']; W = lambda x, y, z: at(x, sd * y / qw, z) # points beside the head, out to one side
        if hk == 'sweep': # back and then up, a second pair under it
            b = at(-.05, sd * .30, .34); m.cone(b, b + (-f * 1.55 * H + r * sd * .62 * H + u * .55 * H) * s, .17 * s * (.7 + .3 * H), HORN, bend=(r * sd * .22 - f * .1 - u * .24) * s * H, n=26, seg=16, pw=.8, ridg=7, ao=ho)
            b = at(-.22, sd * .42, .12); m.cone(b, b + (-f * .95 + r * sd * .5 - u * .02) * s * H, .11 * s, HORN, bend=(r * sd * .1 - u * .1) * s, n=16, seg=12, pw=.85, ridg=4, ao=ho)
        if hk == 'fore': # one great pair that bows out and forward past the jaws, short ones behind
            rope(m, [W(-.05, .42, .24), W(-.25, .95 * H, .46), W(.45, 1.28 * H, .36), W(1.45, 1.0 * H, .10)], .21 * s, HORN, flat=.62, ao=ho, pw=.62); b = at(-.3, sd * .36, .3); m.cone(b, b + (-f * .8 + r * sd * .42 + u * .3) * s, .12 * s, HORN, n=12, seg=10, ao=ho)
        if hk == 'curl': # thick and ringed: up, out, and round to the front
            rope(m, [W(-.1, .34, .34), W(-.72, .66 * H, .74), W(-.70, 1.02 * H, 1.28), W(.02, 1.05 * H, 1.60), W(.52, .88 * H, 1.38)], .25 * s, HORN, n=44, ridg=11, ao=ho, pw=.62); b = at(-.2, sd * .44, -.02); m.cone(b, b + (-f * .8 + r * sd * .5) * s, .12 * s, HORN, n=12, seg=10, ao=ho)
        if hk == 'ram': # coiled beside the cheek
            a_ = np.linspace(0, 1.72 * np.pi, 9); rad = .52 * H * (1 - .46 * np.linspace(0, 1, 9)); rope(m, [W(-.28 - rd * math.sin(q) * .95, .50 + .36 * i / 8, .22 + rd * math.cos(q) - .2) for i, (q, rd) in enumerate(zip(a_, rad))], .22 * s, HORN, n=54, ridg=15, ao=ho, pw=.55)
        if hk == 'nose': # a bone mask with a tall horn on the nose and two that arch over the brow
            if sd > 0: rope(m, [at(1.45, 0, .16), at(1.42, 0, .72 * H), at(1.0, 0, 1.30 * H), at(.50, 0, 1.52 * H)], .26 * s, HORN, flat=.7, ao=ho, pw=.66)
            rope(m, [W(.2, .46, .30), W(-.35, .95 * H, .62), W(-.28, 1.22 * H, 1.14), W(.22, 1.12 * H, 1.46)], .18 * s, HORN, flat=.75, ao=ho, pw=.66); leaf(m, at(.95, sd * .2, .22), -f + r * sd * .42 + u * .10, r * sd * .5 + u, 1.5 * s, .42 * s, HORN, curve=.12, ao=.85)
        if hk == 'crown': # a fan of spines all round the back of the head
            for i, q in enumerate(np.linspace(-.35, 1.45, 6)): b = at(-.2, sd * .42 * math.cos(q), .08 + .34 * math.sin(q)); L = (1.35 - .5 * abs(q - .75)) * H; m.cone(b, b + (-f * .86 + r * sd * .72 * math.cos(q) + u * .78 * math.sin(q)) * s * L, (.10 - .008 * i) * s, HORN, bend=(-f * .1 + u * .06) * s, n=14, seg=9, pw=.8, ao=ho)
        if hk == 'low': # two flat pairs swept back along the skull
            b = at(-.1, sd * .40, .26); m.cone(b, b + (-f * 1.25 * H + r * sd * .78 * H + u * .28) * s, .17 * s, HORN, bend=(r * sd * .24 - f * .05) * s * H, n=20, seg=12, pw=.75, flat=.7, ao=ho); b = at(-.16, sd * .5, -.02); m.cone(b, b + (-f * .85 * H + r * sd * .72 * H - u * .1) * s, .12 * s, HORN, bend=(r * sd * .12) * s, n=14, seg=10, flat=.7, ao=ho)
        if hk == 'crest': # blades that run back from the brow
            leaf(m, at(.45, sd * .16, .36), -f + u * .30 + r * sd * .10, u * .5 + r * sd, 1.95 * s * H, .26 * s, HORN, curve=.10, ao=ho); leaf(m, at(.2, sd * .44, .16), -f + r * sd * .46 + u * .05, u + r * sd * .4, 1.35 * s * H, .20 * s, HORN, curve=.04, ao=ho * .9)
        if hk == 'swirl': # a wave of horn that lifts off the brow and curls at its end
            rope(m, [W(.62, .18, .30), W(.05, .50, .56), W(-.70, .86 * H, .50), W(-1.30, 1.0 * H, .82), W(-1.20, .90 * H, 1.28), W(-.82, .82 * H, 1.10)], .22 * s, HORN, n=46, flat=.5, ao=ho, pw=.5); leaf(m, at(.1, sd * .44, .1), -f + r * sd * .6, u, 1.0 * s, .18 * s, HORN, ao=ho)
        if hk == 'whisk': # long whiskers and a spray of fine spines
            for i, q in enumerate((.1, .5, .95, 1.35)): b = at(-.15, sd * .40 * math.cos(q), .1 + .3 * math.sin(q)); m.cone(b, b + (-f * 1.15 + r * sd * .62 * math.cos(q) + u * .6 * math.sin(q)) * s * H * (1.15 - .1 * i), .075 * s, HORN, bend=(u * .10 - f * .08) * s, n=16, seg=8, pw=.7, ao=ho)
            rope(m, [W(1.55, .2, -.02), W(1.75, .72, .05), W(.9, 1.12, .16), W(-.3, 1.05, .05), W(-1.1, 1.34, .1)], .045 * s, HORN, n=40, seg=8, tip=.15, pw=.5)
        if hk == 'crystal': # cut stones instead of horns
            for x, y, z, dx, dy, dz, L, q in ((-.05, .30, .36, -.75, .32, .66, 1.25, .20), (-.20, .44, .18, -.9, .62, .22, .95, .17), (.28, .24, .40, -.5, .12, .7, .62, .14), (-.12, .48, -.05, -.8, .7, -.15, .62, .13)): b = at(x, sd * y, z); m.cone(b, b + (f * dx + r * sd * dy + u * dz) * s * L * H, q * s, HORN, n=7, seg=5, pw=.55, ao=ho, em=.12)
        if hk == 'ears': # leaves for ears
            for dx, dy, dz, L, q in ((-.55, .95, .42, 1.55, .36), (-.85, .62, .10, 1.15, .27), (-.95, .25, .5, .95, .2)): leaf(m, at(-.1, sd * .38, .22), f * dx + r * sd * dy + u * dz, u - f * .2, L * s, q * s, BODY, curve=.18, side=-.10 * sd)
        if hk not in ('ears', 'none'): b = at(-.12, sd * .44, -.10); m.cone(b, b + (-f * .62 + r * sd * .34 - u * .26) * s, .085 * s, HORN, n=12, seg=10, ao=ho)
        if K['horn']: b = at(.36, sd * .43, .33); m.cone(b, b + (-f * .34 + r * sd * .20 + u * .22) * s * (1 + .7 * top), (.09 + .05 * top) * s, HORN if top else BODY, n=10, seg=10)
        if top: b = at(.70, sd * .46, .44); m.ball(b, np.array([.24, .11, .12]) * s, GLOW, em=3. * eye); m.cone(at(1.04, sd * .28, .40), at(.16, sd * .60, .62), .10 * s, BODY, n=10, seg=10); m.cone(at(1.02, sd * .46, .24), at(.34, sd * .74, .34), .07 * s, BODY, n=10, seg=8); b = at(1.72, sd * .15, .235); m.ball(b, np.array([.11, .06, .05]) * s, GLOW, em=.9 * eye)
        b = J + (jf * .25 + r * sd * .36 - ju * .16) * s; m.cone(b, b + (-jf * .42 + r * sd * .2 - ju * .22) * s * min(1, K['horn']), .07 * s, HORN, n=10, seg=9, ao=ho)
        if K['horn'] > .9: m.cone(J + (jf * 1.5 * qs - ju * .14 + r * sd * .06) * s, J + (jf * 1.38 * qs - ju * .42 + r * sd * .08) * s, .05 * s, HORN, n=8, seg=8)
        e = at(.60, sd * .435, .215); m.ball(e, np.array([.115, .115, .115]) * s, GLOW, em=1.6 * eye)
    for i in range(5 if K['spike'] > .1 else 0): x = .95 - i * .3; b = at(x, 0, .16 + .12 * math.sin(min(1, max(0, 1 - x)) * 2.2) + .12); m.cone(b, b + (-f * .26 + u * (.17 + .035 * i)) * s * (.7 + .4 * K['spike']), .07 * s, HORN, n=8, seg=8, flat=1.6)
    if top and K['spike'] > .1:
        for i, x in enumerate((1.52, 1.24, .98, .66, .30)): b = at(x, 0, np.interp(x, t, h) * .9 + np.interp(x, [-.55, 0, .5, 1.1, 1.7, 2.], [.0, .16, .17, .05, .02, -.03])); q = (.62, .36, .42, .62, .78)[i]; m.cone(b + f * .08 * s, b + (-f * .40 * q + u * (.22 if i else .46) * q) * s, .13 * q * s, HORN, n=9, seg=8, flat=.6)
    if K['beak']: b = at(1.9, 0, .06); rope(m, [b - f * .25 * s + u * .1 * s, b + f * .12 * s + u * .02 * s, b + f * .16 * s - u * .30 * s], .22 * s, HORN, n=14, pw=.6)
    if K['mask']: m.ball(at(1.0, 0, .22), np.array([.42, .44, .36]) * s, GLOW, em=.85)
    if K['frill']: # a fan of spines with skin between them, behind the jaw
        for sd in (-1, 1):
            tip = [at(-.35, sd * .36, .30 - i * .2) + (-f * (1.0 - .08 * abs(i - 1.5)) + r * sd * (.55 + .1 * i) + u * (.45 - .34 * i)) * .95 * s for i in range(4)]; rt = [at(-.32, sd * .38, .26 - i * .13) for i in range(4)]
            for i in range(4): m.cone(rt[i], tip[i], .035 * s, HORN, n=12, seg=7)
            for i in range(3):
                q, g = np.meshgrid(np.linspace(0, 1, 14), np.linspace(0, 1, 14), indexing='ij'); q2 = q * (1 - .28 * np.sin(np.pi * g)); A = rt[i] + (tip[i] - rt[i]) * q2[..., None]; B = rt[i + 1] + (tip[i + 1] - rt[i + 1]) * q2[..., None]; m.grid(A + (B - A) * g[..., None], SKIN, q, g, two=1.)

def wing(m, sh, fwd, up, side, K, lift, fold, wave=0., s=1., curl=.0, body=None):
    if K['wings'] == 'none': return
    if K['wings'] not in ('bat', 'fan'): return wing2(m, sh, fwd, up, side, K, lift, fold, wave, s)
    """sh: shoulder. lift: how far the wing is raised (radians). fold: 0 spread, 1 tucked. side: outward, along with its sign baked in."""
    f, u, r = nrm(fwd), nrm(up), nrm(side); S = K['wing'] * s
    ax = f; out = r * math.cos(lift) + u * math.sin(lift); nor = u * math.cos(lift) - r * math.sin(lift)
    l2 = lift + wave; out2 = r * math.cos(l2) + u * math.sin(l2); nor2 = u * math.cos(l2) - r * math.sin(l2)
    D = lambda a, o: o * math.cos(a) + f * math.sin(a) # a: angle forward from straight out
    el = sh + D(-.35 - .5 * fold, out) * 1.5 * S; wr = el + D(.62 + .35 * fold, out2) * (2.35 - .3 * fold) * S + nor2 * .1 * S
    fan = K['wings'] == 'fan'; ang = [.12, -.42, -.92, -1.42]; L = [4.9, 4.7, 4.1, 3.3]
    if fan: ang = [.20, -.08, -.36, -.64, -.92, -1.20, -1.46]; L = [4.3, 4.75, 4.85, 4.65, 4.2, 3.7, 3.2]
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
    for i in range(len(F) - 1): panel(F[i], F[i + 1], .07 if fan else .16 + .03 * i, .14 if fan else .34)
    t = np.linspace(0, 1, n)[:, None]; inner = el + (hip - el) * t * 1.0 # last finger to the flank
    inner = spline(np.stack([wr, el * .55 + hip * .45 - nor * .1, hip]), n) if False else wr + (hip - wr) * t + (el - wr) * (np.sin(np.pi * t) * .35); panel(F[-1], inner, .10 if fan else .22, .42)
    # the small sail ahead of the arm
    q, g = np.meshgrid(np.linspace(0, 1, 20), np.linspace(0, 1, 12), indexing='ij'); A1 = sh + f * .55 * S; Ps = (A1 + (wr - A1) * q[..., None]) * (1 - g[..., None]) + (np.where(q[..., None] < .45, sh + (el - sh) * (q[..., None] / .45), el + (wr - el) * ((q[..., None] - .45) / .55))) * g[..., None] ; m.grid(Ps, SKIN, q * .5, g, two=1.)
    # bones over the membrane
    arm = spline(np.stack([sh - r * .25, sh + (el - sh) * .5 + nor * .1, el, el + (wr - el) * .5 + nor2 * .06, wr]), 50); m.tube(arm, interp([0, .18, .45, .6, .95, 1], [.42, .36, .21, .23, .15, .17], np.linspace(0, 1, 50)) * s, BODY, 24, disp=scales(30, 14, .022 * s))
    for i, c in enumerate(F): m.tube(c - 0, interp([0, .1, .5, 1], [.125, .095, .06, .012], np.linspace(0, 1, n)) * S, BODY if i else BODY, 12, disp=lambda uu, th: .014 * S * (np.abs(np.sin(uu * 9.4)) > .985))
    m.cone(wr, wr + (f * .85 + out2 * .1 + nor2 * .22) * S * .8, .11 * S, HORN, bend=(out2 * .16) * S, n=12, seg=10)
    m.cone(el, el + (-f * .5 + nor * .15) * S * .6, .1 * S, HORN, n=8, seg=8)
    for c in F: m.cone(c[-7 if K['tips'] else -2], c[-1] + (c[-1] - c[-4]) * (2.6 if K['tips'] else 1.2), (.14 if K['tips'] else .035) * S, SKIN if K['tips'] else HORN, n=8, seg=7, flat=.5, ao=1. if K['tips'] else K['hao'] ** .5, em=K['tips'] * .55)
    if K['tips']: leaf(m, wr, f * .9 + out2 * .5, nor2, 1.9 * S, .22 * S, SKIN, em=.4 * K['tips'])
    return wr

def wing2(m, sh, fwd, up, side, K, lift, fold, wave, s): # feathers, petals or trailing fins
    f, u, r = nrm(fwd), nrm(up), nrm(side); S = K['wing'] * s; out = r * math.cos(lift) + u * math.sin(lift); nor = u * math.cos(lift) - r * math.sin(lift); l2 = lift + wave; out2 = r * math.cos(l2) + u * math.sin(l2); nor2 = u * math.cos(l2) - r * math.sin(l2); D = lambda a, o: o * math.cos(a) + f * math.sin(a); kind = K['wings']
    if kind == 'fin':
        fire = K['mane'] in ('flame', 'fringe')
        for i, (a, L, W) in enumerate([(.10, 4.2, .62), (-.45, 3.9, .60), (-.95, 3.2, .55)]): a = lerp(a, -1.3, fold); leaf(m, sh + f * (.25 - .35 * i), D(a, out2 if i == 0 else out), nor2, L * S, W * S, GLOW if fire else SKIN, curve=-.18, em=np.linspace(.50, .10, 22) if fire else 0., n=22, c=11, side=-.16 * (1 if r @ np.cross(f, u) < 0 else -1))
        return
    el = sh + D(-.35 - .5 * fold, out) * 1.45 * S; wr = el + D(.55 + .35 * fold, out2) * (2.1 - .3 * fold) * S; sg = 1 if r @ np.cross(f, u) < 0 else -1
    arm = spline(np.stack([sh - r * .25, sh + (el - sh) * .5 + nor * .1, el, el + (wr - el) * .5 + nor2 * .06, wr]), 50)
    if kind == 'petal': # four broad petals, each with a rib down its middle
        for (b, a, L, W, o, no) in [(wr, .18, 4.3, .92, out2, nor2), (wr, -.55, 4.4, 1.15, out2, nor2), (arm[36], -1.02, 3.9, 1.12, out2, nor2), (el, -1.38, 3.5, 1.05, out, nor)]:
            a = lerp(a, -1.32, fold); d = D(a, o); leaf(m, b - no * .06, d, no, L * S, W * S, SKIN, curve=-.16, n=26, c=13, side=-.10 * sg, pk=.55, cup=.2); t = np.linspace(0, 1, 20)[:, None]; sd = np.cross(d, no); C = b + d * L * S * t * .96 + sd * (-.10 * sg * L * S * t * t) + no * (-.16 * L * S * t * t + .05); m.tube(C, .07 * S * (1 - t[:, 0]) + .012, BODY, 8)
            for q in (.25, .45, .65):
                for e in (-1, 1): i = int(q * 19); dd = nrm(d * .9 + sd * e * .8); CC = C[i] + dd * W * S * .8 * np.linspace(0, 1, 8)[:, None] - no * .1 * np.linspace(0, 1, 8)[:, None] ** 2; m.tube(CC, np.linspace(.028, .008, 8) * S, BODY, 6)
    else: # feathers: long ones off the hand, shorter down the arm, two rows of cover over them
        rr = np.random.default_rng(5)
        for i in range(9): a = lerp(lerp(.16, -1.12, i / 8), -1.35, fold); leaf(m, wr + (el - wr) * .03 * i - nor2 * .02 * i, D(a, out2), nor2, (4.7 - .17 * i) * S, .30 * S, SKIN, curve=-.13, n=20, side=-.07 * sg, pk=.6, cup=.25)
        for i in range(10): t = i / 9; b = wr + (el - wr) * min(1, t * 1.7) if t < .59 else el + (sh - el) * (t - .59) / .41; a = lerp(lerp(-1.16, -1.55, t), -1.45, fold); leaf(m, b - nor * .05, D(a, out2 if t < .4 else out), nor, lerp(3.2, 2.5, t) * S, .33 * S, SKIN, curve=-.10, n=16, pk=.62, cup=.25)
        for row, (L, ao, n) in enumerate([(1.75, .92, 13), (1.0, 1.05, 15)]):
            for i in range(n): t = i / (n - 1); P = arm[int((1 - t) * 48)]; a = lerp(lerp(-.55, -1.5, t), -1.4, fold); leaf(m, P + nor * (.10 + .07 * row), D(a, out2 if t < .5 else out), nor, L * S * rr.uniform(.9, 1.1), .27 * S, SKIN if row == 0 else HORN if K['horns'] == 'crystal' else BODY, curve=-.06, ao=ao, pk=.6)
    m.tube(arm, interp([0, .18, .45, .6, .95, 1], [.40, .34, .21, .21, .15, .10], np.linspace(0, 1, 50)) * s, BODY, 20, disp=scales(30, 14, .02 * s)); return wr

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
    if K['spike'] < .1: return
    for i in range(i0, i1, step):
        k = (i - i0) / max(1, i1 - i0); h = hgt * (.45 + .55 * math.sin(math.pi * min(1, .15 + k * .8))) * K['spike'] if prof is None else prof(k) * hgt * K['spike']; b = S[i] + U[i] * R[i] * .92; m.cone(b, b + (U[i] * 1. - T[i] * .85) * h, max(.05, h * .26), HORN, ao=K['hao'] ** .5, bend=(-T[i] * .0 + U[i] * .12) * h, n=10, seg=8, flat=.45, up0=np.cross(U[i], T[i]))

def mane(m, S, R, U, T, Sd, K, i0, i1, s=1.):
    k = K['mane']; s = s * K['mlen']; rr = np.random.default_rng(3); ring = lambda i, a: U[i] * math.sin(a) + Sd[i] * math.cos(a)
    if k == 'plates': # big pale plates that overlap like the petals of a closed flower
        N = 9
        for q in range(N):
            f = q / (N - 1); i = int(lerp(i0 - 30, i1, f)); n = 11
            for j in range(n): a = lerp(-.9, math.pi + .9, (j + .5 * (q % 2)) / (n - .5)); d = ring(i, a); L = lerp(1.35, .85, f) * s * rr.uniform(.92, 1.08); leaf(m, S[i] + d * R[i] * .92, -T[i] + d * lerp(.50, .36, f), d, L, L * .36, HORN, curve=.10, pk=.36)
    elif k in ('shag', 'thorns', 'spines'): # coarse hair, or thin thorns
        n, w, L0 = dict(shag=(240, .10, .85), thorns=(64, .07, 1.25), spines=(90, .06, 1.15))[k]
        for q in range(n):
            i = int(lerp(i0 - (110 if k == 'shag' else 10), i1, rr.random())); a = rr.uniform(-.4, math.pi + .4); d = ring(i, a); L = L0 * rr.uniform(.6, 1.1) * s; b = S[i] + d * R[i] * .88; m.cone(b, b + d * L * (.40 if k == 'shag' else .62) - T[i] * L * .95, w * s, SKIN if k == 'shag' else HORN, bend=d * L * .18, n=8, seg=6, flat=.6, ao=.9 if k == 'shag' else K['hao'] ** .5)
    elif k == 'fluff': # a round ball of wool
        for q in range(620):
            f = rr.random(); i = int(lerp(i0, i1 - 6, f)); a = rr.uniform(0, 2 * math.pi); d = ring(i, a); puff = math.sin(math.pi * min(1, .12 + .88 * f)) ** .5; b = S[i] + d * (R[i] * .8 + .38 * s * puff); L = .46 * s * rr.uniform(.7, 1.15); m.cone(b, b + d * L * .8 - T[i] * L * .55, .17 * s, HORN, bend=(ring(i, a + 1.3) * .22) * L, n=6, seg=6, pw=.6)
    elif k == 'flame': # tongues of its own fire
        for q in range(120):
            i = int(lerp(i0 - 130, i1, rr.random() ** .75)); a = rr.normal(math.pi / 2, .62); d = ring(i, a); L = rr.uniform(.6, 1.35) * s; b = S[i] + d * R[i] * .85; m.cone(b, b + d * L * .55 - T[i] * L * 1.05, .15 * s, GLOW, bend=(d * .22 + Sd[i] * rr.uniform(-.2, .2)) * L, n=10, seg=7, flat=.7, em=np.linspace(.52, .12, 10))
    elif k == 'fringe': # a glowing fin down the neck
        for i in range(60, i1, 9): f = (i - 60) / (i1 - 60); L = lerp(.35, 1.15, f) * s; [leaf(m, S[i] + U[i] * R[i] * .9 + Sd[i] * sd * .1, -T[i] * .9 + U[i] * .6 + Sd[i] * sd * .5, Sd[i] * sd + U[i] * .4, L, L * .22, GLOW, em=np.linspace(.9, .3, 12)) for sd in (-1, 1)]
    elif k == 'plume': # long feathers that stand off the neck
        for q in range(9):
            i = int(lerp(i0 + 8, i1, q / 8))
            for j in range(9): a = lerp(-.3, math.pi + .3, j / 8); d = ring(i, a); leaf(m, S[i] + d * R[i] * .85, -T[i] * 1.0 + d * .85, d * .8 + T[i], rr.uniform(1.2, 1.8) * s * (.75 + .35 * q / 8), .30 * s, SKIN, curve=rr.uniform(-.1, .2), side=rr.uniform(-.1, .1))

def deck(m, S, R, U, T, Sd, K, lo=40, hi=400): # what each one wears: lit veins, rock, a ribbon of horn, gold shards, and the end of its tail
    rr = np.random.default_rng(11); n = len(S); ix = np.arange(lo, hi, 4)
    if K['veins'] == 'lines':
        for a in (.35, .95, math.pi - .95, math.pi - .35): q = a + .16 * np.sin(ix * .11 + a * 5); P = S[ix] + (U[ix] * np.sin(q)[:, None] + Sd[ix] * np.cos(q)[:, None]) * (R[ix] * 1.03)[:, None]; m.tube(P, np.clip(R[ix] * .055, .012, .05), GLOW, 8, em=1.1)
    if K['veins'] == 'ember':
        for _ in range(46): i = int(rr.uniform(lo + 20, hi - 20)); a = rr.uniform(-.2, math.pi + .2); k = np.arange(i, min(n - 1, i + int(rr.uniform(10, 24))), 2); q = a + np.cumsum(rr.normal(0, .10, len(k))); P = S[k] + (U[k] * np.sin(q)[:, None] + Sd[k] * np.cos(q)[:, None]) * (R[k] * 1.03)[:, None]; len(k) > 3 and m.tube(P, np.clip(R[k] * .05, .012, .05), GLOW, 7, em=.95)
    if K['plates']:
        q = abs(K['plates']); gem = K['plates'] < 0
        for i in range(lo + 30, hi - 6, 11 if gem else 8):
            for a in np.linspace(.15, math.pi - .15, 5) + (.28 if (i // 8) % 2 else 0) * .8: d = U[i] * math.sin(a) + Sd[i] * math.cos(a); L = R[i] * rr.uniform(.55, 1.05) * q; b = S[i] + d * R[i] * .86; m.cone(b, b + d * L * .9 - T[i] * L * .8, L * .46, HORN if gem else BODY, n=5, seg=5, pw=.45, ao=rr.uniform(.75, 1.1), em=.10 if gem else 0.)
    if K['ribbon']: k = np.arange(30, 396, 2); q = k * .062; P = S[k] + (U[k] * np.sin(q)[:, None] + Sd[k] * np.cos(q)[:, None]) * (R[k] * 1.5 + .30)[:, None]; m.tube(P, np.clip(R[k] * .46, .08, .34), HORN, 12, ry=np.clip(R[k] * .16, .04, .11), em=.06)
    if K['halo']:
        i = 372; c = S[i] + U[i] * .25
        for a in np.linspace(0, 2 * math.pi, 11)[:-1]: d = nrm(Sd[i] * math.cos(a) - T[i] * math.sin(a) + U[i] * .12); leaf(m, c + d * 1.75, d, U[i], 1.25, .27, HORN, em=.16, pk=.3); leaf(m, c + d * 1.85, -d, U[i], .5, .25, HORN, em=.16, pk=.3)
    e, d, u = S[0], -T[0], U[0]; sv = Sd[0]; z = K['end']
    if z == 'fork': [m.cone(e - d * .5, e + d * 1.1 + sv * q * .7, .16, HORN, bend=sv * q * .35, n=12, seg=8, flat=.4, ao=K['hao'] ** .5, em=.5 * K['tips']) for q in (-1, 1)]; m.cone(e - d * .4, e + d * 1.4, .15, HORN, n=12, seg=8, flat=.5, ao=K['hao'] ** .5)
    if z == 'blade': leaf(m, e - d * .3, d, u, 2.0, .46, HORN, pk=.3, ao=K['hao'] ** .5); leaf(m, e - d * .3, d, sv, 2.0, .46, HORN, pk=.3, ao=K['hao'] ** .5)
    if z == 'leaf': [leaf(m, e - d * .3, d + sv * q, u, 1.9, .48, SKIN) for q in (-.5, 0, .5)]
    if z == 'fin': [leaf(m, e - d * .4, d + sv * q, u, 2.5 - abs(q), .42, GLOW if K['mane'] in ('flame', 'fringe') else SKIN, em=np.linspace(.8, .25, 12) if K['mane'] in ('flame', 'fringe') else 0., curve=.06) for q in (-.55, -.18, .18, .55)]
    if z == 'tuft': [m.cone(S[int(q)] , S[int(q)] + (d * 1.1 + u * rr.normal(0, .4) + sv * rr.normal(0, .5)) * rr.uniform(.8, 1.4), .12, SKIN if K['mane'] in ('shag', 'plume') else HORN, n=8, seg=6, flat=.6) for q in rr.uniform(0, 26, 34)]
    if z == 'club': [m.ball(S[int(q)] + u * rr.normal(0, .18) + sv * rr.normal(0, .22), rr.uniform(.22, .42), BODY, n=7) for q in (2, 6, 10, 14, 18, 22)]; [m.cone(S[8], S[8] + (d * rr.uniform(-.3, 1) + sv * rr.normal(0, .9) + u * rr.normal(0, .5)) * .8, .16, HORN, n=6, seg=5, ao=.7) for _ in range(7)]

def flight(kind, ph, dive=0.): # flying straight ahead along +x; ph 0..1 through one wing beat
    K = KIND[kind]; m = Mesh(); w = 2 * np.pi * ph; wv0 = K['wave']; bob = math.sin(w) * .22; tl = K['tail']; nl = K['neck']; G = K['girth']
    x = np.array([-9.2 * tl, -7 * tl, -4.6 * tl, -2.4, -.6, 1.1, 2.3, 2.3 + 1.1 * nl, 2.3 + 2.2 * nl, 2.3 + 3.0 * nl]); yy = np.array([math.sin(w * 1 + 3.9) * 1.15, math.sin(w + 3.0) * .8, math.sin(w + 2.) * .42, math.sin(w + 1.) * .12, 0, 0, 0, math.sin(w) * .05, math.sin(w) * .1, math.sin(w) * .12]); zz = np.array([.1, .0, -.05, 0, bob * .6, bob, bob + .1, bob + .25, bob * .7 + .3, bob * .5 + .2])
    if wv0: k = np.linspace(1, 0, 10); yy = np.sin(w - k * 8.6 + 1.) * 1.55 * wv0 * np.clip(k * 2.4, 0, 1) * (1 - .55 * dive) # a serpent swims
    S = spline(np.stack([x, yy, zz], 1), 420); t = np.linspace(0, 1, 420); R = interp([0, .12, .26, .36, .47, .57, .67, .78, .9, 1], np.array([.03, .18, .40, .80, .80, 1.18, .86, .56, .46, .48]), t) * G; T, U, Sd = torso(m, S, R, K)
    spikes(m, S, R, U, T, K, 14, 372, 11, .62)
    if K['mane']: mane(m, S, R, U, T, Sd, K, 292, 408)
    deck(m, S, R, U, T, Sd, K, 40, 404)
    ls = math.sin(w); lift = .30 + .80 * ls; wv = .55 * math.cos(w) - .1; fold = max(0, -math.cos(w)) * .28; i = 240; sh0 = S[i]
    lift, wv, fold = lerp(lift, .50, dive), lerp(wv, -.35, dive), lerp(fold, .80, dive)
    for sd in (-1, 1):
        wing(m, sh0 + V(.35, sd * .72 * G, .42 * G), V(1, 0, 0), V(0, 0, 1), V(0, sd, 0), K, lift, fold, wv, s=1.22, body=S[150] + V(0, sd * .45 * G, .1))
        if not K['legs']: continue
        if K['run']: g1, g2 = math.sin(w + sd * .35), math.sin(w + 2.2 + sd * .35); a = S[238] + V(0, sd * .62 * G, -.3); leg(m, a, a + V(.5 * g1, sd * .42, -.5), a + V(1.5 * g1 + .5, sd * .30, -.6), 0, .36 * G, .95, 3, V(1, 0, -.1), V(0, 0, 1)); a = S[158] + V(0, sd * .5 * G, -.2); leg(m, a, a + V(-.5 * g2, sd * .5, -.35), a + V(-1.6 * g2 - .4, sd * .35, -.4), 0, .46 * G, 1., 3, V(-1 if g2 > 0 else 1, 0, -.1), V(0, 0, 1)); continue
        a = S[226] + V(0, sd * .62 * G, -.35); leg(m, a, a + V(-.7, sd * .35, -.55), a + V(-1.35, sd * .18, -.55), 0, .34 * G, .8, 3, V(-1, 0, -.2), V(0, 0, 1))
        a = S[158] + V(0, sd * .45 * G, -.2); leg(m, a, a + V(-.6, sd * .5, -.35), a + V(-1.7, sd * .3, -.3), 0, .42 * G, .9, 3, V(-1, 0, -.1), V(0, 0, 1))
    head(m, S[-1] + T[-1] * .25, T[-1] + V(0, 0, -.05), V(0, 0, 1), K, .34 + .1 * math.sin(w) + .3 * dive, 1.72 * (.90 + .10 * G), top=1); return m, K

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
    if K['mane']: mane(m, S, R, Ub, Tn, Sd, K, 292, 404, 1.1)
    deck(m, S, R, Ub, Tn, Sd, K, 40, 400)
    sh0 = S[258]; ax = Tn[250]; bk = Ub[250]
    for sd in (-1, 1):
        tilt = lerp(.95, .46 + over, a); fold = lerp(.62, .0, a); lift = lerp(.75, -.02, a); out = V(sd, .0, 0); f2 = ax * math.cos(tilt) - out * math.sin(tilt); o2 = out * math.cos(tilt) + ax * math.sin(tilt)
        wing(m, sh0 + V(sd * .60 * G, 0, .1) + bk * .45 * G, f2, bk, o2, K, lift, fold, lerp(.3, -.12, a), s=1.12, curl=-.1, body=S[165] + V(sd * .45 * G, .3, 0))
        if not K['legs']: continue
        c = S[262] + V(sd * .74 * G, -.32, -.1); el = c + V(sd * .75, .05 - .3 * b, -.75); hd = el + V(sd * .12, -1.15, .10 + .25 * b); leg(m, c, el, hd, 0, .36 * G, 1.0, 4, V(sd * .2, -1, -.05), V(0, .1, 1))
        c = S[170] + V(sd * .50 * G, -.15, .0); el = c + V(sd * .62, -1.25, -.15); hd = el + V(sd * .12, -.15 - .5 * b, -1.35 + .25 * b); leg(m, c, el, hd, 0, .50 * G, 1.15, 4, V(sd * .15, -1, -.35), V(0, -.3, 1))
    hy = lerp(.1, -.18, b); hf = V(hy, -1, -.62 + .52 * b); head(m, S[-1] + nrm(hf) * .22, hf, V(0, .4, 1), K, .10 + .9 * b, 1.92)
    hj = m.jaw; c, q = math.cos(yaw), math.sin(yaw); Rz = np.array([[c, -q, 0], [q, c, 0], [0, 0, 1]]); m.v = [x @ Rz.T for x in m.v]; m.n = [x @ Rz.T for x in m.n]; m.jaw = Rz @ hj; return m, K
