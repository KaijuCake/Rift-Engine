"""A small sculpting kit: lofted tubes, membranes and spikes turned into triangles, drawn with a depth buffer and lit the way
a painter would block a form in. The result goes to ../homes/paint/brush.py, which repaints it stroke by stroke."""
import os, sys, math, numpy as np, cv2
from numba import njit, prange
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'homes', 'paint'))

def V(*a): return np.array(a, float)
def nrm(v): v = np.asarray(v, float); return v / (np.linalg.norm(v, axis=-1, keepdims=True) + 1e-9)
def lerp(a, b, t): return a + (b - a) * t
def sst(a, b, x): t = np.clip((np.asarray(x, float) - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def spline(P, n): # a smooth curve through the points
    P = np.asarray(P, float); m = len(P); Q = np.vstack([2 * P[0] - P[1], P, 2 * P[-1] - P[-2]]); t = np.linspace(0, m - 1, n); i = np.minimum(t.astype(int), m - 2); f = (t - i)[:, None]
    a, b, c, d = Q[i], Q[i + 1], Q[i + 2], Q[i + 3]; return .5 * (2 * b + (c - a) * f + (2 * a - 5 * b + 4 * c - d) * f ** 2 + (3 * b - a - 3 * c + d) * f ** 3)
def interp(xs, ys, t): # smooth 1D profile
    from scipy.interpolate import PchipInterpolator
    return PchipInterpolator(xs, ys)(np.clip(t, xs[0], xs[-1]))
def frames(P, up0=(0, 0, 1)): # tangent, up and side along a curve without twisting
    T = nrm(np.gradient(P, axis=0)); U = np.zeros_like(P); u = V(*up0)
    if abs(nrm(u) @ T[0]) > .98: u = V(.12, 1., .05)
    for i in range(len(P)): u = u - T[i] * (u @ T[i]); u = u / (np.linalg.norm(u) + 1e-9); U[i] = u
    return T, U, np.cross(U, T)

class Mesh:
    def __init__(m): m.v, m.f, m.n, m.a, m.k = [], [], [], [], 0
    def grid(m, P, mat, au=None, av=None, em=0., ao=1., wrap=False, flip=False, two=0.):
        """P: (r, c, 3). Attributes per vertex: material, u, v, own light, occlusion, thinness (how much light passes through)."""
        r, c = P.shape[:2]; du = np.gradient(P, axis=0)
        if wrap: Q = np.concatenate([P[:, -2:-1], P, P[:, 1:2]], 1); dv = (Q[:, 2:] - Q[:, :-2]) / 2
        else: dv = np.gradient(P, axis=1)
        N = nrm(np.cross(du, dv)) * (-1 if flip else 1)
        if au is None: au = np.linspace(0, 1, r)[:, None] * np.ones((1, c))
        if av is None: av = np.linspace(0, 1, c)[None] * np.ones((r, 1))
        full = lambda q: np.broadcast_to(np.asarray(q, float), (r, c))
        A = np.stack([full(mat), au, av, full(em), full(ao), full(two)], -1); idx = np.arange(r * c).reshape(r, c) + m.k
        a, b, d, e = idx[:-1, :-1], idx[:-1, 1:], idx[1:, :-1], idx[1:, 1:]
        F = np.concatenate([np.stack([a, b, d], -1).reshape(-1, 3), np.stack([b, e, d], -1).reshape(-1, 3)])
        m.v.append(P.reshape(-1, 3)); m.n.append(N.reshape(-1, 3)); m.a.append(A.reshape(-1, 6)); m.f.append(F); m.k += r * c
    def tube(m, C, rad, mat, seg=48, ry=None, up0=(0, 0, 1), disp=None, shape=None, em=0., ao=1., cap=True, U=None):
        """A tube round the curve C: rad across, ry up; shape(th) bends the cross-section; disp(u, th) raises the skin."""
        n = len(C); T, U0, S = frames(C, up0)
        if U is not None: U0 = U; S = np.cross(U0, T)
        th = np.linspace(0, 2 * np.pi, seg + 1); u = np.linspace(0, 1, n)[:, None] * np.ones((1, seg + 1)); TH = th[None] * np.ones((n, 1))
        rx = np.broadcast_to(np.asarray(rad, float), (n,))[:, None]; r2 = rx if ry is None else np.broadcast_to(np.asarray(ry, float), (n,))[:, None]
        x, y = np.cos(TH) * rx, np.sin(TH) * r2
        if shape is not None: x, y = shape(u, TH, x, y)
        P = C[:, None] + S[:, None] * x[..., None] + U0[:, None] * y[..., None]
        if disp is not None:
            d = disp(u, TH); D = nrm(S[:, None] * np.cos(TH)[..., None] + U0[:, None] * np.sin(TH)[..., None]); P = P + D * d[..., None]
        m.grid(P, mat, u, TH / (2 * np.pi), em, ao, wrap=True)
        return P
    def cone(m, a, b, r, mat, bend=(0, 0, 0), n=14, seg=12, em=0., pw=1., flat=1., up0=(0, 0, 1), ridg=0, ao=1.):
        a, b = np.asarray(a, float), np.asarray(b, float); t = np.linspace(0, 1, n)[:, None]; C = a + (b - a) * t + np.asarray(bend, float) * (4 * t * (1 - t)) ; R = r * (1 - t[:, 0]) ** pw + r * .02
        if ridg: R = R * (1 + .10 * np.abs(np.sin(t[:, 0] * np.pi * ridg)))
        m.tube(C, R, mat, seg, ry=R * flat, up0=up0, em=em if np.isscalar(em) else np.asarray(em)[:, None], ao=ao)
    def ball(m, c, r, mat, em=0., n=20):
        th = np.linspace(0, np.pi, n); ph = np.linspace(0, 2 * np.pi, 2 * n); r = np.broadcast_to(np.asarray(r, float), (3,))
        P = np.stack([np.sin(th)[:, None] * np.cos(ph)[None] * r[0], np.sin(th)[:, None] * np.sin(ph)[None] * r[1], np.cos(th)[:, None] * np.ones(2 * n)[None] * r[2]], -1) + np.asarray(c, float); m.grid(P, mat, em=em, wrap=True)
    def out(m):
        if not m.v: m.ball((0, 0, -99), .01, 0) # an empty frame
        return np.concatenate(m.v), np.concatenate(m.n), np.concatenate(m.a), np.concatenate(m.f)

@njit(cache=True, fastmath=True)
def _raster(X, Y, Z, N, A, F, W, H, zb, nb, ab):
    for t in range(F.shape[0]):
        i, j, k = F[t, 0], F[t, 1], F[t, 2]; x0, y0, x1, y1, x2, y2 = X[i], Y[i], X[j], Y[j], X[k], Y[k]; D = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0)
        if abs(D) < 1e-9 or Z[i] <= 0 or Z[j] <= 0 or Z[k] <= 0: continue
        a0, a1 = max(0, int(min(x0, x1, x2))), min(W - 1, int(max(x0, x1, x2)) + 1); b0, b1 = max(0, int(min(y0, y1, y2))), min(H - 1, int(max(y0, y1, y2)) + 1)
        for y in range(b0, b1 + 1):
            for x in range(a0, a1 + 1):
                px, py = x + .5, y + .5; v = ((px - x0) * (y2 - y0) - (x2 - x0) * (py - y0)) / D; w = ((x1 - x0) * (py - y0) - (px - x0) * (y1 - y0)) / D; u = 1 - v - w
                if u < -1e-4 or v < -1e-4 or w < -1e-4: continue
                z = u * Z[i] + v * Z[j] + w * Z[k]
                if z < zb[y, x]:
                    zb[y, x] = z
                    for c in range(3): nb[y, x, c] = u * N[i, c] + v * N[j, c] + w * N[k, c]
                    for c in range(A.shape[1]): ab[y, x, c] = u * A[i, c] + v * A[j, c] + w * A[k, c]
                    ab[y, x, 0] = A[i, 0]

class Cam:
    """fov 0 = parallel view, 'scale' pixels per unit."""
    def __init__(c, eye, at, up, W, H, fov=0., scale=60.):
        c.e = np.asarray(eye, float); c.f = nrm(np.asarray(at, float) - c.e); c.s = nrm(np.cross(c.f, np.asarray(up, float))); c.u = np.cross(c.s, c.f); c.W, c.H, c.fov, c.sc = W, H, fov, scale
    def pt(c, P):
        d = np.asarray(P, float) - c.e; x, y, z = d @ c.s, d @ c.u, d @ c.f
        k = c.sc if not c.fov else (c.H / 2 / math.tan(math.radians(c.fov) / 2)) / np.maximum(z, 1e-3); return c.W / 2 + x * k, c.H / 2 - y * k, z

def render(mesh, cam, key, shadow=True, size=1400):
    v, n, a, f = mesh.out(); W, H = cam.W, cam.H; X, Y, Z = cam.pt(v); zb = np.full((H, W), 1e9); nb = np.zeros((H, W, 3)); ab = np.zeros((H, W, a.shape[1])); _raster(X, Y, Z, n, a, f, W, H, zb, nb, ab)
    hit = zb < 1e8; nb = nrm(nb); yy, xx = np.mgrid[0:H, 0:W] + .5; z = np.where(hit, zb, 0)
    k = 1 / cam.sc if not cam.fov else z / (H / 2 / math.tan(math.radians(cam.fov) / 2)); P = cam.e + cam.f * z[..., None] + cam.s * ((xx - W / 2) * k)[..., None] - cam.u * ((yy - H / 2) * k)[..., None]
    view = -cam.f if not cam.fov else nrm(cam.e - P); face = (nb * view).sum(-1); nb = nb * np.where(face < 0, -1, 1)[..., None] # every skin shows both sides
    sh = np.ones((H, W))
    if shadow:
        c = v.mean(0); R = np.abs(v - c).max() * 1.75; L = nrm(np.asarray(key, float)); lc = Cam(c + L * R * 2, c, (0.13, 0.2, 1), size, size, 0, size / (2 * R)); lx, ly, lz = lc.pt(v); lb = np.full((size, size), 1e9); t0 = np.zeros((size, size, 3)); t1 = np.zeros((size, size, 1)); _raster(lx, ly, lz, n, a[:, :1], f, size, size, lb, t0, t1)
        qx, qy, qz = lc.pt(P); acc = 0; bias = R * .02
        for dx, dy in ((0, 0), (2, 1), (-2, 1), (1, -2), (-1, -2), (3, 3), (-3, 3), (3, -3), (-3, -3)):
            d = lb[np.clip(qy + dy, 0, size - 1).astype(int), np.clip(qx + dx, 0, size - 1).astype(int)]; acc = acc + (qz < d + bias)
        sh = acc / 9
    # soft contact shade: places that sit behind their surroundings
    oc = np.ones((H, W)); far = np.where(hit, zb, np.nan); base = np.nanmax(far) if hit.any() else 1; g = np.where(hit, zb, base).astype(np.float32); unit = 1 / (cam.sc if not cam.fov else (H / 2 / math.tan(math.radians(cam.fov) / 2)) / np.nanmean(far)) if hit.any() else 1
    wgt = hit.astype(np.float32)
    for s in (4, 10, 26): b = cv2.GaussianBlur(g * wgt, (0, 0), s) / (cv2.GaussianBlur(wgt, (0, 0), s) + 1e-4); oc *= 1 - np.clip((g - b) / (s * unit * 2.4), 0, .42)
    return dict(hit=hit, z=zb, n=nb, a=ab, P=P, view=view, shadow=sh, oc=oc, face=np.abs(face))
