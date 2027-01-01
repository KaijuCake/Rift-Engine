"""python3 build.py paint [names]   paints the pictures into a cache folder (FX_CACHE, default ./cache)
   python3 build.py pack            lays them out as sheets in img/fx and writes img/fx/sheets.json"""
import os, sys, json, math, time, numpy as np, cv2
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE); CACHE = os.environ.get('FX_CACHE', os.path.join(HERE, 'cache')); OUT = os.path.join(HERE, '..', '..', 'img', 'fx')
FLY, ROAR = 8, 8
Z_ = .68 # how much of the painted size the game needs
DRAGONS = ('elder', 'scorcher', 'firebrand', 'kadregrin', 'whiteflame', 'dune', 'mountain', 'mindsplitter', 'harnessed', 'fae', 'empyrean', 'seraphic', 'drakehound', 'grimwyrm', 'direwing', 'inviolus', 'gemdragon', 'eclipse', 'cloud', 'corrupted', 'ocean')
def jobs():
    import props as P
    J = {k: getattr(P, k) for k in ('boom', 'puff', 'blaze', 'shock', 'slash', 'bolts', 'comet', 'beam', 'tornado', 'dome', 'swirl', 'halo', 'hoop', 'eye', 'banner', 'chain', 'shardburst', 'vines', 'limbs', 'splash', 'rocks', 'cracks', 'storm')}
    J['rays'] = lambda: P.rays((384, 384)); J['sword'] = lambda: [P.sword()]; J['axe'] = lambda: [P.axe()]; J['hammer'] = lambda: [P.hammer()]
    for k in P.CIRC: J['c_' + k] = (lambda k: lambda: [P.circle(k, (320, 320))])(k)
    J['bits'] = lambda: list(P.bits().values())
    return J
def ROARCAM():
    from shade import Cam
    return Cam((0, -16, -1.8), (1.1, 0, 1.0), (0, 0, 1), 1760, 1440, 69)
def dragon(kind, part, i):
    from shade import flight, roar, Cam, render, planes, brushed
    if part == 'fly': m, K = flight(kind, i / FLY); W = 1240; c = Cam((-1.7, 0, 60), (-1.7, 0, 0), (0, 1, 0), W, W, 0, 51); key = (.35, .5, 1); r1, r2 = (-.3, -.8, .4), (.5, .8, .3); out = (620, 620)
    elif part == 'dive': m, K = flight(kind, .25, 1.); W = 1240; c = Cam((-1.7, 0, 60), (-1.7, 0, 0), (0, 1, 0), W, W, 0, 51); key = (.35, .5, 1); r1, r2 = (-.3, -.8, .4), (.5, .8, .3); out = (620, 620)
    else: m, K = roar(kind, (i + .35) / (ROAR - .65)); c = ROARCAM(); key = (-.7, -.75, .9); r1, r2 = (.9, .35, .3), (.1, -.35, -.9); out = (800, 654)
    p = planes(render(m, c, key), key, r1, r2); return brushed(p, out, seed=4 + i)
def paint_one(n):
    t = time.time(); os.makedirs(CACHE, exist_ok=True)
    if n.startswith('d:'): _, k, part, i = n.split(':'); p = dragon(k, part, int(i)); np.savez_compressed(f'{CACHE}/d_{k}_{part}_{i}.npz', **{a: (b * 255).astype(np.uint8) for a, b in p.items()})
    else: fr = jobs()[n](); np.savez_compressed(f'{CACHE}/{n}.npz', V=np.stack([(v * 255).astype(np.uint8) for v, a in fr]), A=np.stack([(a * 255).astype(np.uint8) for v, a in fr]))
    return n, round(time.time() - t, 1)
def names(): return [f'd:{k}:{p}:{i}' for k in DRAGONS for p, c in (('fly', FLY), ('dive', 1), ('roar', ROAR)) for i in range(c)] + list(jobs())
if __name__ == '__main__' and sys.argv[1] == 'paint':
    from multiprocessing import Pool
    w = sys.argv[2:]; L = [n for n in names() if not w or any(n.startswith(q) for q in w)]
    with Pool(4) as p:
        for n, t in p.imap_unordered(paint_one, L): print(n, t, flush=True)
if __name__ == '__main__' and sys.argv[1] == 'names': print(' '.join(names()))

# ---------------------------------------------------------------- sheets
GROUPS = dict(core=['boom', 'puff', 'blaze', 'shock', 'slash', 'comet', 'halo', 'hoop', 'bits', 'swirl', 'rays', 'cracks', 'rocks'] + ['c_ring1', 'c_ring2', 'c_ring3', 'c_fury', 'c_calm', 'c_mind', 'c_body', 'c_chaos', 'c_order'],
              arms=['bolts', 'beam', 'tornado', 'dome', 'sword', 'axe', 'hammer', 'eye', 'banner', 'chain', 'c_void', 'c_time', 'c_moon'], rise=['shardburst', 'vines', 'limbs', 'splash'], storm=['storm'])
Q = dict(core=(70, 80), arms=(70, 80), rise=(72, 78), storm=(70, 60))
def load(n): z = np.load(f'{CACHE}/{n}.npz'); return z['V'], z['A']
def trim(V, A, pad=2): # cut every picture of a set to the same box
    m = A.max(0) > 6; ys, xs = np.where(m.any(1))[0], np.where(m.any(0))[0]
    if not len(ys): return V, A, (0, 0)
    y0, y1, x0, x1 = max(0, ys[0] - pad), min(m.shape[0], ys[-1] + pad + 1), max(0, xs[0] - pad), min(m.shape[1], xs[-1] + pad + 1); return V[:, y0:y1, x0:x1], A[:, y0:y1, x0:x1], (x0, y0)
def shelf(items, W=2048): # tallest first, left to right
    x = y = h = 0; pos = {}
    for k, (w, hh) in sorted(items.items(), key=lambda t: -t[1][1]):
        if x + w > W: x, y, h = 0, y + h, 0
        pos[k] = (x, y); x += w; h = max(h, hh)
    return pos, y + h
def webp(path, rgb, a=None, q=80): # value as grey, cover as alpha
    from PIL import Image
    im = Image.fromarray(rgb if a is None else np.dstack([rgb, a]), 'RGB' if a is None else 'RGBA'); im.save(path, quality=q, alpha_quality=62, method=6, exact=False); return os.path.getsize(path)
def pack():
    os.makedirs(OUT, exist_ok=True); M = dict(files={}, s={}); tot = 0
    from props import bits
    for g, L in GROUPS.items():
        cells, info = {}, {}
        for n in L:
            V, A = load(n); fw, fh = V.shape[2], V.shape[1]
            if n != 'bits' and n != 'storm': V, A, (ox, oy) = trim(V, A)
            else: ox = oy = 0
            info[n] = (V, A, fw, fh, ox, oy)
            for i in range(len(V)): cells[(n, i)] = (V.shape[2] + 2, V.shape[1] + 2)
        W = 1002 if g == 'storm' else 2048; pos, H = shelf(cells, W); Vv = np.zeros((H, W), np.uint8); Aa = np.zeros((H, W), np.uint8)
        for (n, i), (x, y) in pos.items(): V, A = info[n][0][i], info[n][1][i]; Vv[y + 1:y + 1 + V.shape[0], x + 1:x + 1 + V.shape[1]] = V; Aa[y + 1:y + 1 + V.shape[0], x + 1:x + 1 + V.shape[1]] = A
        s = webp(f'{OUT}/{g}.webp', np.dstack([Vv] * 3), Aa, Q[g][0]); tot += s; print(g, W, H, s // 1024, 'KB'); M['files'][g] = [W, H]
        for n in L: V, A, fw, fh, ox, oy = info[n]; M['s'][n] = dict(f=g, w=V.shape[2], h=V.shape[1], W=fw, H=fh, x=int(ox), y=int(oy), at=[[pos[(n, i)][0] + 1, pos[(n, i)][1] + 1] for i in range(len(V))])
    M['art'] = json.load(open(os.path.join(HERE, 'artcols.json'), encoding='utf-8')) # two colors read off every card's picture: the strongest one and the light in it
    M['bits'] = {k: i for i, k in enumerate(['ember', 'spark', 'star', 'leaf', 'petal', 'feather', 'chip', 'needle', 'heart', 'card', 'rune', 'chevron', 'turn'])}
    for k in DRAGONS:
        cells, info = {}, {}
        for part, fr in (('fly', [('fly', i) for i in range(FLY)] + [('dive', 0)]), ('roar', [('roar', i) for i in range(ROAR)])):
            Z = [np.load(f'{CACHE}/d_{k}_{p}_{i}.npz') for p, i in fr]; P = {c: np.stack([z[c] for z in Z]) for c in 'VGMNA'}; zk = Z_ * (1.3 if k == 'elder' else 1); P = {c: np.stack([cv2.resize(f, None, fx=zk, fy=zk, interpolation=cv2.INTER_AREA) for f in v]) for c, v in P.items()}; fw, fh = P['V'].shape[2], P['V'].shape[1]; m = np.maximum(P['A'], (P['G'] > 26) * 255).max(0) > 6; ys, xs = np.where(m.any(1))[0], np.where(m.any(0))[0]; b = (ys[0], ys[-1] + 1, xs[0], xs[-1] + 1); P = {c: v[:, b[0]:b[1], b[2]:b[3]] for c, v in P.items()}; h, w = P['V'].shape[1:]; h -= h % 2; w -= w % 2; info[part] = (P, fw, fh, b, w, h)
            for i in range(len(fr)): cells[(part, i)] = (w + 2, h + 2)
        W = 1800; pos, H = shelf(cells, W); H += H % 2; big = {c: np.zeros((H, W), np.uint8) for c in 'VGMNA'}
        for (p, i), (x, y) in pos.items():
            P, fw, fh, b, w, h = info[p]
            for c in 'VGMNA': big[c][y + 1:y + 1 + h, x + 1:x + 1 + w] = P[c][i][:h, :w]
        s1 = webp(f'{OUT}/{k}.webp', np.dstack([big['V']] * 3), big['A'], 74); half = lambda q: cv2.resize(q, (W // 2, H // 2), interpolation=cv2.INTER_AREA); s2 = webp(f'{OUT}/{k}-m.webp', np.dstack([half(big['G']), half(big['M']), half(big['N'])]), None, 70); tot += s1 + s2; print(k, W, H, s1 // 1024, s2 // 1024, 'KB'); M['files'][k] = [W, H]
        from dragon import roar; X, Y, _ = ROARCAM().pt(roar(k, 7.35 / 7.35)[0].jaw[None]); M.setdefault('jaw', {})[k] = [round(float(X[0]) / 1760, 3), round(float(Y[0]) / 1440, 3)]
        for p in info: P, fw, fh, b, w, h = info[p]; M['s'][f'{k}_{p}'] = dict(f=k, w=int(w), h=int(h), W=fw, H=fh, x=int(b[2]), y=int(b[0]), at=[[pos[(p, i)][0] + 1, pos[(p, i)][1] + 1] for i in range(len(P['V']))])
    import hashlib; M['v'] = hashlib.md5(b''.join(open(f'{OUT}/{f}.webp', 'rb').read() for f in sorted(M['files'] if all(os.path.exists(f'{OUT}/{f}.webp') for f in M['files']) else []))).hexdigest()[:8] # so a browser never pairs new numbers with an old picture
    json.dump(M, open(f'{OUT}/sheets.json', 'w', encoding='utf-8'), separators=(',', ':'), ensure_ascii=False); print('all', tot // 1024, 'KB')
if __name__ == '__main__' and sys.argv[1] == 'pack': pack()
