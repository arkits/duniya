"""Procedural texturing for Mira's clothing atlases (numpy only; called from scripts/mira_legacy.py).

Every atlas is described by baked per-texel maps: object-space position P, normal N, a part id,
the part's local UV (pockets, straps), pointiness and ambient occlusion. The functions below turn
those into base colour, roughness, metalness and a height field, which becomes a tangent-space
normal map. Colours are written as sRGB 0..255 tuples and converted to linear for blending.
"""
import numpy as np


def lin(c):
    c = np.asarray(c, np.float32) / 255.0
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def to_srgb(x):
    x = np.clip(x, 0, 1)
    return np.where(x <= 0.0031308, x * 12.92, 1.055 * x ** (1 / 2.4) - 0.055)


def ss(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def _hash(ix, iy, iz, seed):
    h = (ix * 73856093) ^ (iy * 19349663) ^ (iz * 83492791) ^ (seed * 2654435761)
    h = h & 0xFFFFFFFF
    h = ((h ^ (h >> 13)) * 1274126177) & 0xFFFFFFFF
    h = h ^ (h >> 16)
    return (h & 0xFFFFFF).astype(np.float32) / float(0xFFFFFF)


def vnoise(P, f, seed=0):
    """Smooth 3D value noise in [0,1]."""
    Q = P * np.asarray(f, np.float32)
    i = np.floor(Q).astype(np.int64)
    t = Q - i
    t = t * t * (3 - 2 * t)
    out = 0
    for dx in (0, 1):
        wx = t[:, 0] if dx else 1 - t[:, 0]
        for dy in (0, 1):
            wy = t[:, 1] if dy else 1 - t[:, 1]
            for dz in (0, 1):
                wz = t[:, 2] if dz else 1 - t[:, 2]
                out = out + wx * wy * wz * _hash(i[:, 0] + dx, i[:, 1] + dy, i[:, 2] + dz, seed)
    return out


def fbm(P, f, octaves=4, seed=0):
    tot, amp, norm = 0, 1.0, 0
    for k in range(octaves):
        tot = tot + amp * vnoise(P, np.asarray(f, np.float32) * (2 ** k), seed + k * 17)
        norm += amp
        amp *= 0.5
    return tot / norm


def mix(a, b, t):
    t = np.asarray(t, np.float32)
    if t.ndim == 1 and np.ndim(a) and np.shape(a)[-1] == 3:
        t = t[:, None]
    return a + (b - a) * t


def stitches(d, along, width=0.0007, dash=0.004, at=0.004):
    """Dashed stitch line at distance `at` from an edge; d and along in metres."""
    line = 1 - ss(width * 0.5, width, np.abs(d - at))
    gap = (np.mod(along, dash) < dash * 0.62).astype(np.float32)
    return line * gap


def edge_dist(luv, w, h):
    """Distance to a local-UV patch border in metres for a w x h patch, plus a perimeter coordinate."""
    u, v = luv[:, 0], luv[:, 1]
    du = np.minimum(u, 1 - u) * w
    dv = np.minimum(v, 1 - v) * h
    d = np.minimum(du, dv)
    along = np.where(du < dv, v * h, u * w)
    return d, along


class Out:
    """Accumulates per-texel material channels for one atlas."""

    def __init__(self, n):
        self.col = np.zeros((n, 3), np.float32)
        self.rough = np.full(n, 0.7, np.float32)
        self.metal = np.zeros(n, np.float32)
        self.height = np.zeros(n, np.float32)

    def put(self, m, col, rough, metal=0.0, height=0.0):
        self.col[m] = col if np.ndim(col) == 2 else np.broadcast_to(col, (m.sum(), 3))
        self.rough[m] = rough
        self.metal[m] = metal
        self.height[m] = height


# --------------------------------------------------------------------------- jacket
def jacket(P, N, part, luv, ao, pt, open_fn):
    n = len(P)
    o = Out(n)
    x, y, z = P[:, 0], P[:, 1], P[:, 2]
    mott = fbm(P, 7, 4, 1)
    fine = fbm(P, 55, 3, 2)
    base = lin((76, 40, 36))   # oxblood, sun-faded towards brown
    worn = lin((122, 94, 84))
    dark = lin((40, 20, 19))
    col = base * (0.85 + 0.3 * mott[:, None]) * (0.93 + 0.14 * fine[:, None])
    # distressing: convex edges, seams and patchy rub marks go lighter and drier
    rub = ss(0.56, 0.68, fbm(P, 11, 4, 3)) * 0.45
    edge = ss(0.53, 0.62, pt) * (0.5 + 0.5 * fbm(P, 40, 2, 4)) * ((part == 1) | (part == 5))
    sleeve = np.abs(x) > 0.2
    elbow = sleeve * ss(0.05, 0.0, np.abs(np.abs(x) - 0.41)) * ss(0.4, 0.7, fbm(P, 30, 2, 5))
    cuff = (part == 5) * 0.6
    wear = np.clip(rub * 0.6 + edge + elbow * 0.6 + cuff, 0, 1)
    col = mix(col, worn * (0.85 + 0.3 * fine[:, None]), wear * 0.5)
    crease = np.clip((1 - ao) * 1.4, 0, 1)
    col = mix(col, dark, crease * 0.6)
    # scuffs and fine scratches
    scr = 1 - ss(0.0, 0.012, np.abs(vnoise(P, (90, 90, 9), 6) - 0.5))
    scr *= ss(0.55, 0.75, vnoise(P, 6, 7))
    col = mix(col, worn, scr * 0.5)
    # pebble grain + wrinkles
    grain = vnoise(P, 900, 8) * 0.5 + vnoise(P, 1900, 9) * 0.25
    wr = fbm(P, (24, 24, 50), 3, 10)
    sleeve_folds = sleeve * np.sin(np.abs(x) * 210 + 9 * fbm(P, 12, 2, 11)) * (0.6 + 0.4 * ss(0.35, 0.5, np.abs(x)))
    h = grain * 0.22 + wr * 0.6 + sleeve_folds * 0.3 - crease * 0.25
    rough = 0.5 + 0.22 * wear + 0.08 * fine
    # yoke and hem-band seams with top-stitching
    for zz in (1.366, 0.905):
        dd = np.abs(z - zz)
        groove = 1 - ss(0.0, 0.0018, dd)
        h -= groove * 0.9
        col = mix(col, dark, groove * 0.5)
        st = stitches(z - zz, x * 0.7 + y * 0.7, at=0.0045) * (np.abs(x) < 0.21)
        col = mix(col, lin((70, 34, 30)), st * 0.7)
        h -= st * 0.4
    # front zip: tape and teeth along the opening edges
    hz = open_fn(z)
    dz = np.abs(np.abs(x) - hz)
    front = (y < -0.02) & (z < 1.40) & (part == 1)
    tape = front & (dz < 0.009)
    teeth = front & (dz < 0.0042) & (np.mod(z, 0.0034) < 0.0022)
    col = np.where(tape[:, None], lin((24, 22, 22)) * (0.9 + 0.2 * fine[:, None]), col)
    rough = np.where(tape, 0.75, rough)
    h = np.where(tape, -0.3 + (1 - ss(0.0, 0.0015, np.abs(dz - 0.0075))) * 0.5, h)
    o.col[:] = col
    o.rough[:] = rough
    o.height[:] = h
    o.col[teeth] = lin((118, 108, 92))
    o.rough[teeth] = 0.38
    o.metal[teeth] = 1.0
    o.height[teeth] = 0.9
    # chest pockets and flaps: raised edges with double top-stitching
    for pid, w, hh in ((2, 0.086, 0.105), (3, 0.094, 0.038)):
        m = part == pid
        if not m.any():
            continue
        d, along = edge_dist(luv[m], w, hh)
        st = stitches(d, along, at=0.0035) + stitches(d, along, at=0.0065)
        o.col[m] = mix(o.col[m], lin((66, 30, 28)), np.clip(st, 0, 1) * 0.8)
        o.height[m] -= np.clip(st, 0, 1) * 0.5
        o.col[m] = mix(o.col[m], worn, ss(0.004, 0.0, d) * 0.45)
    m = part == 4  # snaps
    o.put(m, lin((112, 96, 72)) * (0.8 + 0.3 * fine[m][:, None]), 0.36, 1.0, 0.0)
    return o


# --------------------------------------------------------------------------- fabric: henley, cargos, sling bag
def fabric(P, N, part, luv, ao, pt, legs):
    n = len(P)
    o = Out(n)
    x, y, z = P[:, 0], P[:, 1], P[:, 2]
    fine = fbm(P, 60, 3, 21)
    mott = fbm(P, 8, 4, 22)
    crease = np.clip((1 - ao) * 1.3, 0, 1)
    # henley: charcoal slub knit with a three-button placket
    m = part == 10
    if m.any():
        Pm = P[m]
        rib = np.sin(Pm[:, 0] * 2 * np.pi * 420 + np.sin(Pm[:, 2] * 40) * 2) * 0.5 + 0.5
        c = lin((50, 50, 52)) * (0.85 + 0.25 * mott[m][:, None]) * (0.9 + 0.2 * rib[:, None])
        c = mix(c, lin((22, 22, 24)), crease[m] * 0.6)
        h = rib * 0.25 + fbm(Pm, 30, 2, 23) * 0.6
        xm, ym, zm = Pm[:, 0], Pm[:, 1], Pm[:, 2]
        plk = (np.abs(xm + 0.004) < 0.013) & (zm > 1.30) & (zm < 1.44) & (ym < 0)
        edge = (np.abs(np.abs(xm + 0.004) - 0.013) < 0.0012) & (zm > 1.30) & (zm < 1.44) & (ym < 0)
        h = np.where(edge, h - 0.8, h)
        r = np.ones(m.sum(), np.float32) * 0.9
        but = np.zeros(m.sum(), bool)
        for bz in (1.325, 1.36, 1.395):
            dd = np.hypot(xm + 0.004, zm - bz)
            b = (dd < 0.0055) & (ym < 0)
            but |= b
            h = np.where(b, 0.8 - dd * 60, h)
        c = np.where(but[:, None], lin((34, 33, 32)), c)
        r = np.where(but, 0.45, r)
        o.col[m], o.rough[m], o.height[m] = c, r, h
    # cargo trousers: charcoal twill, articulated knee panels, dust at the hems
    m = (part >= 11) & (part <= 13)
    if m.any():
        Pm, Nm = P[m], N[m]
        xm, ym, zm = Pm[:, 0], Pm[:, 1], Pm[:, 2]
        twill = np.sin((zm * 1.0 + (xm + ym) * 0.55) * 2 * np.pi * 520) * 0.5 + 0.5
        c = lin((54, 55, 54)) * (0.82 + 0.3 * mott[m][:, None]) * (0.93 + 0.12 * twill[:, None])
        h = twill * 0.22 + fbm(Pm, (30, 30, 12), 3, 24) * 0.8
        # leg-relative coordinates
        sx = np.where(xm > 0, 1, -1)
        cx = np.where(xm > 0, legs[1][0], legs[-1][0])
        cy = np.where(xm > 0, legs[1][1], legs[-1][1])
        az = np.arctan2(ym - cy, (xm - cx) * sx)  # 0 = outer side, -pi/2 = front
        legpart = zm < 0.84
        # knee panel: front of the leg between 0.39 and 0.57 m
        kp = legpart & (np.abs(az + np.pi / 2) < 0.95) & (zm > 0.385) & (zm < 0.575)
        kd = np.minimum(np.minimum(zm - 0.385, 0.575 - zm), (0.95 - np.abs(az + np.pi / 2)) * 0.07)
        seam = legpart & (np.abs(kd) < 0.0016) & (np.abs(az + np.pi / 2) < 1.0) & (zm > 0.38) & (zm < 0.58)
        h = np.where(kp, h + 0.35, h)
        h = np.where(seam, h - 1.0, h)
        st = stitches(kd, zm + az * 0.05, at=0.004) * kp
        c = mix(c, lin((92, 90, 84)), st * 0.6)
        c = np.where(kp[:, None], c * 0.93, c)
        # side seams
        os_ = legpart & (np.abs(az) < 0.025)
        ins = legpart & (np.abs(np.abs(az) - np.pi) < 0.03)
        h = np.where(os_ | ins, h - 0.7, h)
        # waistband seam + fly
        h = np.where(np.abs(zm - 1.012) < 0.0015, h - 0.9, h)
        fly = (np.abs(xm - 0.022) < 0.0012) & (zm > 0.9) & (zm < 1.01) & (ym < -0.05)
        h = np.where(fly, h - 0.8, h)
        # wear: dust at the hems, scuffed knees, darker creases
        dust = ss(0.32, 0.2, zm) * (0.5 + 0.5 * fbm(Pm, 20, 3, 25)) + kp * 0.25 * fbm(Pm, 25, 2, 26)
        c = mix(c, lin((112, 104, 92)), np.clip(dust, 0, 1) * 0.45)
        c = mix(c, lin((26, 26, 26)), crease[m] * 0.55)
        r = 0.86 + 0.08 * dust
        o.col[m], o.rough[m], o.height[m] = c, r, h
        # pocket stitches
        for pid, w, hh in ((12, 0.12, 0.16), (13, 0.13, 0.045)):
            mm = part[m] == pid
            if not mm.any():
                continue
            d, along = edge_dist(luv[m][mm], w, hh)
            stt = np.clip(stitches(d, along, at=0.004) + stitches(d, along, at=0.007), 0, 1)
            sub = np.where(m)[0][mm]
            o.col[sub] = mix(o.col[sub], lin((96, 94, 86)), stt * 0.65)
            o.height[sub] -= stt * 0.5 + ss(0.002, 0.0, d) * 0.4
    # sling: olive-grey ripstop pouch, ribbed webbing strap
    m = part == 14
    if m.any():
        v = luv[m][:, 1]
        u = luv[m][:, 0]
        rib = np.sin(v * 2 * np.pi * 55) * 0.5 + 0.5
        c = lin((76, 76, 66)) * (0.85 + 0.2 * mott[m][:, None]) * (0.9 + 0.15 * rib[:, None])
        edge = (np.abs(np.mod(u, 0.25) - 0.0) < 0.02) | (np.abs(np.mod(u, 0.25) - 0.25) < 0.02)
        o.col[m], o.rough[m], o.height[m] = c, 0.82, rib * 0.5 - edge * 0.3
    m = part == 15
    if m.any():
        Pm = P[m]
        u, v = luv[m][:, 0], luv[m][:, 1]
        grid = ((np.mod(Pm[:, 0] * 180 + Pm[:, 2] * 40, 1) < 0.1) | (np.mod(Pm[:, 2] * 180 - Pm[:, 1] * 40, 1) < 0.1)).astype(np.float32)
        c = lin((80, 80, 70)) * (0.8 + 0.3 * mott[m][:, None]) * (1 - 0.08 * grid[:, None])
        c = mix(c, lin((30, 31, 26)), crease[m] * 0.7)
        # zip along the top-front edge of the bag (the sphere's u runs around the bag, v along it)
        zip_ = (np.abs(u - 0.125) < 0.011) & (v > 0.12) & (v < 0.88)
        teeth = zip_ & (np.mod(v * 190, 1) < 0.55)
        c = np.where(zip_[:, None], lin((28, 28, 26)), c)
        c = np.where(teeth[:, None], lin((70, 70, 66)), c)
        h = grid * 0.3 + fbm(Pm, 25, 3, 27) * 0.9 - zip_ * 0.4
        o.col[m], o.rough[m], o.height[m] = c, np.where(zip_, 0.5, 0.8), h
    return o


# --------------------------------------------------------------------------- gear: boots, gloves, watch, belt, holster
def gear(P, N, part, luv, ao, pt, feet, watch):
    n = len(P)
    o = Out(n)
    x, y, z = P[:, 0], P[:, 1], P[:, 2]
    fine = fbm(P, 60, 3, 31)
    mott = fbm(P, 9, 4, 32)
    crease = np.clip((1 - ao) * 1.3, 0, 1)
    leather = lin((34, 31, 30)) * (0.8 + 0.35 * mott[:, None])
    scuff = lin((96, 86, 76))
    grain = vnoise(P, 800, 33) * 0.3 + fbm(P, 40, 3, 34) * 0.6
    # boots
    m = (part == 20) | (part == 21)
    if m.any():
        Pm, Nm = P[m], N[m]
        xm, ym, zm = Pm[:, 0], Pm[:, 1], Pm[:, 2]
        cx = np.where(xm > 0, feet[1][0], feet[-1][0])
        wear = ss(0.53, 0.64, pt[m]) * fbm(Pm, 30, 2, 35) + ss(0.06, 0.0, zm) * (Nm[:, 1] < -0.3) * 0.6 * fbm(Pm, 18, 2, 36)
        c = mix(leather[m], scuff, np.clip(wear, 0, 1) * 0.7)
        c = mix(c, lin((14, 13, 13)), crease[m] * 0.5)
        h = grain[m]
        r = 0.55 + 0.25 * wear
        sole = zm < 0.021
        lug = np.sin(zm * 2 * np.pi * 220) * 0.5 + 0.5
        c = np.where(sole[:, None], lin((22, 21, 20)) * (0.9 + 0.2 * lug[:, None]), c)
        h = np.where(sole, lug * 0.9, h)
        r = np.where(sole, 0.92, r)
        welt = (zm > 0.021) & (zm < 0.027)
        st = welt & (np.mod(np.arctan2(ym, xm - cx) * 60, 1) < 0.5) & (np.abs(zm - 0.024) < 0.0009)
        h = np.where(welt, h - 0.4, h)
        c = np.where(st[:, None], lin((88, 76, 60)), c)
        # laces up the front
        front = (Nm[:, 1] < -0.35) & (zm > 0.04) & (zm < 0.205)
        lx = np.abs(xm - cx)
        lace_w = 0.014
        period = 0.0135
        ph = np.mod(zm, period) / period
        zig = np.abs(lx / lace_w - np.abs(ph * 2 - 1))
        lace = front & (lx < lace_w) & (zig < 0.18)
        eye = front & (np.abs(lx - lace_w - 0.002) < 0.0024) & (np.abs(np.mod(zm, period) - period / 2) < 0.0024)
        tongue = front & (lx < lace_w + 0.001)
        c = np.where(tongue[:, None], c * 0.7, c)
        c = np.where(lace[:, None], lin((30, 29, 28)) * (0.9 + 0.2 * fine[m][:, None]), c)
        h = np.where(lace, 0.9, np.where(tongue, h - 0.2, h))
        c = np.where(eye[:, None], lin((90, 84, 74)), c)
        mt = np.where(eye, 1.0, 0.0)
        r = np.where(eye, 0.4, np.where(lace, 0.8, r))
        o.col[m], o.rough[m], o.metal[m], o.height[m] = c, r, mt, h
    # fingerless gloves: leather with a padded knuckle panel and a wrist strap
    m = part == 22
    if m.any():
        Pm, Nm = P[m], N[m]
        ax = np.abs(Pm[:, 0])
        c = leather[m] * 0.85
        h = grain[m]
        pad = (Nm[:, 2] > 0.35) & (ax > 0.70) & (ax < 0.745)
        h = np.where(pad, h + 0.6 + 0.4 * (np.sin(ax * 2 * np.pi * 110) > 0.6), h)
        pd = np.minimum(ax - 0.70, 0.745 - ax)
        st = pad & (np.abs(pd - 0.003) < 0.0007)
        c = np.where(pad[:, None], lin((22, 21, 21)), c)
        c = np.where(st[:, None], lin((60, 56, 52)), c)
        strap = (ax > 0.616) & (ax < 0.636)
        c = np.where(strap[:, None], lin((40, 40, 40)), c)
        h = np.where(strap, h + 0.4 + 0.2 * np.sin(ax * 2 * np.pi * 400), h)
        wear = ss(0.53, 0.63, pt[m]) * 0.6
        c = mix(c, scuff, wear * 0.5)
        o.col[m], o.rough[m], o.height[m] = c, np.where(strap, 0.85, 0.55 + 0.2 * wear), h
    # watch
    m = part == 23
    if m.any():
        v = luv[m][:, 1]
        rib = np.sin(v * 2 * np.pi * 90) * 0.5 + 0.5
        o.put(m, lin((24, 24, 25)) * (0.9 + 0.15 * rib[:, None]), 0.7, 0.0, rib * 0.6)
    wc, wn = np.asarray(watch[0], np.float32), np.asarray(watch[1], np.float32)
    m = part == 24
    if m.any():
        o.put(m, lin((74, 74, 78)) * (0.85 + 0.25 * fine[m][:, None]), 0.34, 1.0, fine[m])
    m = part == 25
    if m.any():
        Pm, Nm = P[m], N[m]
        top = (Nm @ wn) > 0.8
        rel = Pm - wc
        rel = rel - np.outer(rel @ wn, wn)
        r = np.linalg.norm(rel, axis=1)
        ref = np.cross(wn, [1, 0, 0])
        ref /= np.linalg.norm(ref)
        ang = np.arctan2(rel @ np.cross(wn, ref), rel @ ref)
        bezel = top & (r > 0.0125)
        marks = top & (r > 0.0085) & (r < 0.0115) & (np.mod(ang / (2 * np.pi) * 12 + 0.5, 1) < 0.12)
        hands = top & (r < 0.009) & ((np.abs(ang - 1.0) < 0.08) | (np.abs(ang + 2.2) < 0.06))
        c = np.where(top[:, None], lin((18, 19, 21)), lin((74, 74, 78)))
        c = np.where(bezel[:, None], lin((40, 40, 42)), c)
        c = np.where((marks | hands)[:, None], lin((170, 168, 160)), c)
        o.col[m] = c
        o.rough[m] = np.where(top & ~bezel, 0.2, 0.35)
        o.metal[m] = np.where(top & ~bezel & ~marks & ~hands, 0.0, 1.0)
        o.height[m] = np.where(bezel, np.sin(ang * 30) * 0.5, 0)
    # belt webbing and buckle
    m = part == 26
    if m.any():
        v = luv[m][:, 1]
        rib = np.sin(v * 2 * np.pi * 70) * 0.5 + 0.5
        o.put(m, lin((30, 30, 30)) * (0.85 + 0.2 * rib[:, None]) * (0.9 + 0.2 * mott[m][:, None]), 0.82, 0.0, rib * 0.5)
    m = part == 27
    if m.any():
        d, along = edge_dist(luv[m], 0.056, 0.04)
        slot = (d > 0.008) & (d < 0.012)
        o.put(m, lin((38, 38, 40)) * (0.85 + 0.25 * fine[m][:, None]), np.where(slot, 0.6, 0.42), 0.75, np.where(slot, -0.8, 0.2))
    # holster rig
    for pid, w, hh in ((28, None, None), (31, 0.032, 0.22), (29, 0.075, 0.2), (30, 0.056, 0.17)):
        m = part == pid
        if not m.any():
            continue
        if pid in (28, 31):
            v = luv[m][:, 1] if pid == 28 else luv[m][:, 1] * 0.22
            rib = np.sin(v * 2 * np.pi * (70 if pid == 28 else 300)) * 0.5 + 0.5
            o.put(m, lin((40, 40, 38)) * (0.85 + 0.2 * rib[:, None]), 0.85, 0.0, rib * 0.5)
        else:
            d, along = edge_dist(luv[m], w, hh)
            st = np.clip(stitches(d, along, at=0.004), 0, 1)
            c = mix(leather[m] * 1.1, lin((80, 74, 66)), st * 0.6)
            c = mix(c, scuff, ss(0.53, 0.64, pt[m]) * 0.5)
            c = mix(c, lin((12, 12, 12)), crease[m] * 0.5)
            o.put(m, c, 0.5, 0.0, grain[m] - st * 0.5)
    return o


# --------------------------------------------------------------------------- image helpers
def dilate(img, valid, iters=6):
    """Grow valid texels outwards so filtering and mips do not pull in the background."""
    img = img.copy()
    valid = valid.copy()
    for _ in range(iters):
        acc = np.zeros_like(img)
        cnt = np.zeros(valid.shape, np.float32)
        for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0)):
            sv = np.roll(valid, (dy, dx), (0, 1))
            si = np.roll(img, (dy, dx), (0, 1))
            acc += si * sv[..., None] if img.ndim == 3 else si * sv
            cnt += sv
        grow = (~valid) & (cnt > 0)
        if img.ndim == 3:
            img[grow] = acc[grow] / cnt[grow][:, None]
        else:
            img[grow] = acc[grow] / cnt[grow]
        valid = valid | grow
    return img


def height_to_normal(Hm, strength):
    gx = (np.roll(Hm, -1, 1) - np.roll(Hm, 1, 1)) * 0.5
    gy = (np.roll(Hm, -1, 0) - np.roll(Hm, 1, 0)) * 0.5
    nx, ny = -gx * strength, -gy * strength
    nz = np.ones_like(Hm)
    ln = np.sqrt(nx * nx + ny * ny + nz * nz)
    return np.stack([nx / ln, ny / ln, nz / ln], -1) * 0.5 + 0.5


def blur(img, r=1):
    out = img.copy()
    for _ in range(r):
        out = (out * 4 + np.roll(out, 1, 0) + np.roll(out, -1, 0) + np.roll(out, 1, 1) + np.roll(out, -1, 1)) / 8
    return out
