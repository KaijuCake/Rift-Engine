"""Turns a drawn sculpture into painter's planes: value (light), glow (its own light), skin and horn (which paint goes where), alpha."""
from sculpt import *
from dragon import *
def sm(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def planes(g, key, rim1, rim2, seed=1, veins=True, spill=1.):
    n, a, hit = g['n'], g['a'], g['hit']; L = nrm(np.asarray(key, float)); lam = (n * L).sum(-1); mat = a[..., 0]; u, v, em, ao, two = [a[..., i] for i in range(1, 6)]
    skin, horn, belly, glow, flesh = [(np.round(mat) == i) & hit for i in (SKIN, HORN, BELLY, GLOW, FLESH)]; fres = 1 - np.clip(g['face'], 0, 1); oc = g['oc']
    direct = sm(-.05, .62, lam) * g['shadow']; through = sm(-.1, .8, -lam) * two # light coming through the wings
    r1, r2 = [sm(.15, .85, (n * nrm(np.asarray(r, float))).sum(-1)) * sm(.35, .85, fres) for r in (rim1, rim2)]
    tex = cv2.GaussianBlur(np.random.default_rng(seed).random(hit.shape).astype(np.float32), (0, 0), 9); tex = (tex - tex.mean()) / tex.std()
    val = .09 + .40 * direct * (.75 + .25 * lam) + .025 * tex + .10 * np.clip(.5 + .5 * n[..., 2], 0, 1); val = val + .40 * r1 + .24 * r2
    val = np.where(skin, .07 + .20 * direct + .30 * through + .30 * r1 + (.30 * np.clip(u, 0, 1) ** 1.5) * (.35 + .65 * np.clip(direct + through, 0, 1)) + .035 * tex, val)
    if veins: vv = np.abs(((v * 4 + .25 * np.sin(u * 9 + v * 5)) % 1) - .5) * 2; ve = sm(.86, 1., vv) * sm(.1, .5, u); val = np.where(skin, val * (1 - .28 * ve) - .06 * np.exp(-((v * (1 - v)) / .05)) , val)
    val = np.where(horn, .22 + .56 * direct + .35 * r1 + .2 * u, val); val = np.where(horn, val * np.clip(ao, 0, 1.15), val); val = np.where(belly, val * 1.12 + .07, val); val = np.where(flesh, .20 + .25 * direct, val)
    val = np.where(glow, .34 + .62 * np.clip(em, 0, 1), val * (oc ** 1.15)); G = np.where(glow, np.clip(em, 0, 1), np.where(flesh, em, 0)); G = np.where(skin, .20 * sm(.80, 1., u) + .16 * through, G); G = np.where(horn, .22 * sm(.72, 1., u), G); G = G + np.where(glow | flesh, 0, em); G = G + np.where(skin, .34, .85) * r2 * (.5 + .5 * oc)
    # light spilling from the lit parts
    src = np.where(glow | (flesh & (em > .2)), np.clip(em, 0, 1.2), 0).astype(np.float32); sp = sum(cv2.GaussianBlur(src, (0, 0), s) * w for s, w in ((6, .7), (18, 1.0), (46, 1.2))) * spill
    val = np.clip((val + sp * .22 * hit) * 1.22, 0, 1); G = np.clip(G + sp * .55, 0, 1)
    A = hit.astype(np.float32); return dict(V=(val * A).astype(np.float32), G=G.astype(np.float32), M=(skin * 1.).astype(np.float32), N=(horn * 1.).astype(np.float32), B=((belly) * 1.).astype(np.float32), A=A)

from brush import paint, canvas_grain
def lut(t, c):
    c = np.array([[int(x[i:i + 2], 16) for i in (1, 3, 5)] for x in c]) / 255; u = np.clip(t, 0, 1) * (len(c) - 1); i = np.minimum(u.astype(int), len(c) - 2); f = (u - i)[..., None]; return (c[i] * (1 - f) + c[i + 1] * f).astype(np.float32)
def look(p, body, skin, horn, glow): # what the browser will do with the planes
    M, N = p['M'][..., None], p['N'][..., None]; return lut(p['V'], body) * np.clip(1 - M - N, 0, 1) + lut(p['V'], skin) * M + lut(p['V'], horn) * N, p['G'][..., None] * np.array(glow, np.float32)
PRE = dict(body=['#05060c', '#1a1e2c', '#434c62', '#93a9c0', '#f0ffff'], skin=['#120812', '#4a1c30', '#9a4a5a', '#e0a0a0', '#ffeee6'], horn=['#1a1214', '#5a4a42', '#b8a48a', '#f0e4cc', '#ffffff'], glow=(.27, .94, 1.))
def brushed(p, out, seed=4, sizes=(14, 7, 3.6, 2.), keep=.22, over=1.5):
    """Repaint every plane with the same strokes, then bring it to its final size."""
    w, h = int(out[0] * over), int(out[1] * over); q = {k: cv2.resize(v.astype(np.float32), (w, h), interpolation=cv2.INTER_AREA) for k, v in p.items()}
    # carry color past the silhouette so strokes at the rim don't pick up black
    A = q['A']; a = np.clip(A, 1e-3, 1); s = {}
    for k in ('V', 'M', 'N'):
        x = q[k] if k != 'V' else q[k]; f = x.copy(); wt = A.copy()
        for r in (3, 8): b = cv2.GaussianBlur(x, (0, 0), r) / (cv2.GaussianBlur(A, (0, 0), r) + 1e-3); f = np.where(wt > .5, f / np.where(wt > .5, a, 1), np.where(cv2.GaussianBlur(A, (0, 0), r) > .02, b, f)); wt = np.maximum(wt, (cv2.GaussianBlur(A, (0, 0), r) > .02) * 1.)
        s[k] = np.clip(f, 0, 1).astype(np.float32)
    s['G'] = q['G']; C, E = look(s, **PRE); C = C * (.25 + .75 * A[..., None]); d = np.clip(cv2.GaussianBlur(np.abs(cv2.Laplacian(cv2.cvtColor(C, cv2.COLOR_RGB2GRAY), cv2.CV_32F)), (0, 0), 4) * 14, 0, 1)
    o = paint([C, E, s['V'][..., None], s['G'][..., None], s['M'][..., None], s['N'][..., None], A[..., None]], d, sizes=sizes, seed=seed, keep=keep); sz = (out[0], out[1]); z = [cv2.resize(o[..., 6 + i], sz, interpolation=cv2.INTER_AREA) for i in range(5)]
    return dict(V=np.clip(z[0], 0, 1), G=np.clip(z[1], 0, 1), M=np.clip(z[2], 0, 1), N=np.clip(z[3], 0, 1), A=sm(.12, .85, z[4]))
def comp(p, bg, pre=PRE): C, E = look(p, **pre); A = p['A'][..., None]; c = C * A + bg * (1 - A); return 1 - (1 - c) * (1 - np.clip(E, 0, 1))
