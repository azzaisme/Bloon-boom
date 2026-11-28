#!/usr/bin/env python3
"""Popfinity style test: weird hand-inked rubber-hose cartoon.

Prints klad ops as JSON lines.  Build with art/build.sh.

Purpose: decide the look.  Focus: the blower (a toad in a bowler hat) blowing
a bubble.  Light: one key light from the top left, so highlights sit top left
and ink is heavier bottom right.

Everything is drawn back to front on one paint layer: a fill, then its ink.
"""
import json
import math
import random

W, H = 1800, 1100
INK = "#17122b"
CREAM = "#f4ead0"
OUT = []
rng = random.Random(7)


def emit(op):
    OUT.append(json.dumps(op))


# ------------------------------------------------------------------ geometry

class T:
    """Translate, rotate (degrees), scale, applied to points drawn around 0,0."""

    def __init__(self, x=0.0, y=0.0, s=1.0, rot=0.0, parent=None):
        self.x, self.y, self.s, self.rot, self.parent = x, y, s, math.radians(rot), parent

    def pt(self, p):
        c, sn = math.cos(self.rot), math.sin(self.rot)
        x = self.x + self.s * (p[0] * c - p[1] * sn)
        y = self.y + self.s * (p[0] * sn + p[1] * c)
        return self.parent.pt((x, y)) if self.parent else (x, y)

    def scale(self):
        return self.s * (self.parent.scale() if self.parent else 1.0)

    def at(self, x=0.0, y=0.0, s=1.0, rot=0.0):
        return T(x, y, s, rot, self)


def spline(pts, closed=True, per=10):
    """Catmull-Rom through the points."""
    n = len(pts)
    out = []
    segs = n if closed else n - 1
    for i in range(segs):
        if closed:
            p0, p1, p2, p3 = pts[(i - 1) % n], pts[i], pts[(i + 1) % n], pts[(i + 2) % n]
        else:
            p0, p1, p2, p3 = pts[max(i - 1, 0)], pts[i], pts[i + 1], pts[min(i + 2, n - 1)]
        for k in range(per):
            t = k / per
            t2, t3 = t * t, t * t * t
            out.append(tuple(
                0.5 * ((2 * p1[a]) + (-p0[a] + p2[a]) * t + (2 * p0[a] - 5 * p1[a] + 4 * p2[a] - p3[a]) * t2
                       + (-p0[a] + 3 * p1[a] - 3 * p2[a] + p3[a]) * t3) for a in (0, 1)))
    if not closed:
        out.append(tuple(pts[-1]))
    return out


def oval(cx, cy, rx, ry, n=40, wobble=0.0, start=0.0):
    ph = rng.uniform(0, 6.28)
    pts = []
    for i in range(n):
        a = start + 2 * math.pi * i / n
        k = 1 + wobble * (math.sin(2 * a + ph) * 0.6 + math.sin(3 * a + ph * 2) * 0.4)
        pts.append((cx + rx * k * math.cos(a), cy + ry * k * math.sin(a)))
    return pts


# ------------------------------------------------------------------ marks

def fill(pts, colour, t):
    emit({"op": "fill", "layer": "art", "color": colour,
          "polygon": [[round(v, 1) for v in t.pt(p)] for p in pts]})


def ink(pts, t, size=9.0, colour=INK, closed=False, taper=True, weight=True, flat=False):
    """A brush line through the points: heavier bottom right, with a slow wobble."""
    pts = list(pts)
    if closed:
        pts = pts + pts[:max(2, len(pts) // 14)]  # run past the start so the ends overlap
    n = len(pts)
    ph = rng.uniform(0, 6.28)
    out = []
    for i, p in enumerate(pts):
        a = pts[min(i + 1, n - 1)]
        b = pts[max(i - 1, 0)]
        dx, dy = a[0] - b[0], a[1] - b[1]
        d = math.hypot(dx, dy) or 1
        pr = 0.78
        if weight:  # the outward normal of a clockwise outline; heavier facing away from the light
            nx, ny = dy / d, -dx / d
            pr += 0.2 * (nx * 0.7 + ny * 0.7)
        pr += 0.07 * math.sin(i * 0.45 + ph)
        if flat:
            pr = 0.85
        if taper and not closed:
            edge = min(i, n - 1 - i) / max(1, n * 0.22)
            pr *= 0.25 + 0.75 * min(1, edge)
        x, y = t.pt(p)
        out.append([round(x, 1), round(y, 1), round(max(0.12, min(1, pr)), 2)])
    emit({"op": "stroke", "layer": "art", "brush": "ink", "size": round(size * t.scale(), 1),
          "color": colour, "points": out, "taper": [0, 0]})


def blob(pts, colour, t, size=9.0, line=INK):
    fill(pts, colour, t)
    ink(pts, t, size, line, closed=True)


def hose(ctrl, t, colour, width=15.0):
    """A rubber-hose limb: a fat ink line with a thinner coloured one on top."""
    pts = spline(ctrl, closed=False, per=12)
    ink(pts, t, width + 13, INK, taper=False, flat=True)
    ink(pts, t, width, colour, taper=False, flat=True)


def shade(hex_colour, k):
    r, g, b = (int(hex_colour[i:i + 2], 16) for i in (1, 3, 5))
    tr, tg, tb = (36, 24, 66) if k <= 1 else (255, 248, 226)
    f = abs(1 - k)
    r, g, b = (round(c + (tc - c) * f) for c, tc in ((r, tr), (g, tg), (b, tb)))
    return f"#{r:02x}{g:02x}{b:02x}"


# ------------------------------------------------------------------ faces

def pie_eye(cx, cy, rx, ry, t, look=-0.6, cut=0.9):
    """A black eye with a wedge cut out of it, the wedge pointing at `look` radians."""
    pts = [(cx, cy)]
    n = 26
    for i in range(n + 1):
        a = look + cut / 2 + (2 * math.pi - cut) * i / n
        pts.append((cx + rx * math.cos(a), cy + ry * math.sin(a)))
    fill(pts, INK, t)


def star_pts(cx, cy, r):
    return [(cx + r * (1 if i % 2 == 0 else 0.45) * math.cos(-math.pi / 2 + i * math.pi / 5),
             cy + r * (1 if i % 2 == 0 else 0.45) * math.sin(-math.pi / 2 + i * math.pi / 5)) for i in range(10)]


def bubble_face(r, t, mood):
    ex, ey = 0.27 * r, -0.02 * r
    if mood == "scared":
        for sx in (-1, 1):
            fill(oval(sx * ex + 0.04 * r, ey, 0.2 * r, 0.25 * r, 20), "#ffffff", t)
            ink(oval(sx * ex + 0.04 * r, ey, 0.2 * r, 0.25 * r, 20), t, 4, closed=True)
            fill(oval(sx * ex + 0.06 * r, ey + 0.04 * r, 0.06 * r, 0.08 * r, 10), INK, t)
        blob(oval(0.04 * r, 0.42 * r, 0.1 * r, 0.14 * r, 14), "#7a2438", t, 4)
    elif mood == "bliss":
        for sx in (-1, 1):
            ink(spline([(sx * ex - 0.14 * r, ey + 0.04 * r), (sx * ex, ey - 0.1 * r), (sx * ex + 0.14 * r, ey + 0.04 * r)],
                       False), t, 5.5)
        ink(spline([(-0.16 * r, 0.26 * r), (0, 0.4 * r), (0.16 * r, 0.26 * r)], False), t, 5)
    elif mood == "stars":
        for sx in (-1, 1):
            blob(star_pts(sx * ex + 0.03 * r, ey, 0.2 * r), "#fff3a8", t, 4)
        blob(spline([(-0.15 * r, 0.3 * r), (0.03 * r, 0.26 * r), (0.2 * r, 0.3 * r), (0.03 * r, 0.5 * r)], True, 5),
             "#7a2438", t, 4)
    else:
        angry = mood == "angry"
        for sx in (-1, 1):
            pie_eye(sx * ex + 0.03 * r, ey, 0.105 * r, 0.17 * r, t)
            if angry:
                ink([(sx * ex - sx * 0.2 * r + 0.03 * r, ey - 0.34 * r), (sx * ex + sx * 0.12 * r + 0.03 * r, ey - 0.16 * r)],
                    t, 6.5, taper=False)
        if angry:
            ink(spline([(-0.14 * r, 0.42 * r), (0.03 * r, 0.32 * r), (0.2 * r, 0.42 * r)], False), t, 5)
        else:
            ink(spline([(-0.13 * r, 0.28 * r), (0.03 * r, 0.38 * r), (0.2 * r, 0.26 * r)], False), t, 5)


COLOURS = {
    "cyan": "#3fc4ee",
    "mint": "#5fd98a",
    "purple": "#a877f2",
    "amber": "#ffab3d",
    "rose": "#ff6a9c",
}
RAINBOW = ["#ff6a9c", "#ffab3d", "#ffe45c", "#5fd98a", "#3fc4ee", "#a877f2"]


def bubble(r, colour, t, mood="calm", rainbow=False, squash=1.0):
    """A wobbly bubble around 0,0.  colour None with rainbow=True for the wildcard."""
    lw = max(5.0, r * 0.1)
    rx, ry = r * squash, r / squash
    body = oval(0, 0, rx, ry, 44, wobble=0.022)
    if rainbow:
        n = len(RAINBOW)
        rr = r * 0.985
        ca, sa = math.cos(0.5), math.sin(0.5)
        for i, c in enumerate(RAINBOW):
            a, b = -rr + 2 * rr * i / n, -rr + 2 * rr * (i + 1) / n
            top = [(a + (b - a) * k / 8, -math.sqrt(max(0, rr * rr - (a + (b - a) * k / 8) ** 2))) for k in range(9)]
            band = top + [(x, -y) for x, y in reversed(top)]
            fill([(x * ca - y * sa, x * sa + y * ca) for x, y in band], c + "e6", t)
        edge = INK
    else:
        fill(body, shade(colour, 1.12) + "ec", t)
        # darker crescent away from the light
        cres = [(rx * 0.93 * math.cos(a), ry * 0.93 * math.sin(a)) for a in [(-0.5 + 2.1 * k / 14) for k in range(15)]]
        cres += [(rx * 0.93 * math.cos(a) - 0.2 * r, ry * 0.93 * math.sin(a) - 0.2 * r)
                 for a in [(1.6 - 2.1 * k / 14) for k in range(15)]]
        fill(cres, shade(colour, 0.74) + "90", t)
        edge = shade(colour, 0.3)
    # an old cartoon window-pane highlight, top left
    hl = t.at(-0.42 * r, -0.44 * r, rot=-38)
    fill(spline([(-0.2 * r, -0.13 * r), (0.2 * r, -0.17 * r), (0.24 * r, 0.1 * r), (-0.22 * r, 0.15 * r)], True, 6),
         "#fffdf2ee", hl)
    bar = shade(colour, 1.1) if colour else "#ffe45c"
    ink([(0.0, -0.17 * r), (0.01 * r, 0.14 * r)], hl, max(3, r * 0.045), bar, taper=False, flat=True)
    ink([(-0.22 * r, 0.0), (0.23 * r, -0.02 * r)], hl, max(3, r * 0.045), bar, taper=False, flat=True)
    fill(oval(0.55 * r, 0.5 * r, 0.07 * r, 0.07 * r, 10), "#fffdf2b0", t)
    bubble_face(r, t, mood)
    ink(body, t, lw, edge, closed=True)


# ------------------------------------------------------------------ the blower

TOAD = "#9fb24c"
TOAD_D = "#6f8a3a"
BELLY = "#f1e3b4"
RED = "#d9503f"
GLOVE = "#fbf6e6"


def glove(x, y, t, rot=0.0, grip=False):
    g = t.at(x, y, rot=rot)
    blob(spline([(-20, -6), (-14, -22), (2, -26), (12, -30), (22, -24), (30, -12), (30, 4), (22, 18), (4, 24),
                 (-14, 18)], True, 6), GLOVE, g, 7)
    ink(spline([(6, -24), (8, -14), (4, -6)], False), g, 4)
    ink(spline([(20, -20), (20, -10), (16, -2)], False), g, 4)
    # the cuff
    blob(spline([(-26, -10), (-18, -14), (-14, 20), (-22, 24), (-30, 8)], True, 5), GLOVE, g, 6)


def wand(hx, hy, cx, cy, t, edge_on=False):
    ink([(hx, hy + 26), (hx + (cx - hx) * 0.5, hy + (cy + 34 - hy) * 0.5), (cx, cy + 34)], t, 20, INK, taper=False, flat=True)
    ink([(hx, hy + 26), (hx + (cx - hx) * 0.5, hy + (cy + 34 - hy) * 0.5), (cx, cy + 34)], t, 9, RED, taper=False, flat=True)
    rx = 17 if edge_on else 34
    ring = oval(cx, cy, rx, 36, 30, wobble=0.02)
    fill(ring, "#c8f0ffb0", t)
    ink(spline([(cx - rx * 0.5, cy - 14), (cx - rx * 0.35, cy - 24), (cx - rx * 0.05, cy - 27)], False), t, 5, "#fffdf2")
    ink(ring, t, 17, INK, closed=True, flat=True)
    ink(ring, t, 7, "#ffd447", closed=True, flat=True)
    # a soap drip
    blob(spline([(cx - 5, cy + 38), (cx + 5, cy + 38), (cx + 6, cy + 52), (cx, cy + 60), (cx - 6, cy + 52)], True, 5),
         "#bfeaff", t, 4)


def blower(t, pose):
    blowing = pose == "blow"
    # shadow on the floor
    fill(oval(10, 4, 140, 17, 30), "#00000066", t)

    # far arm, behind the body
    if blowing:
        hose([(-52, -200), (-100, -196), (-128, -232)], t, TOAD_D)
        glove(-138, -246, t, rot=-120)
    else:
        hose([(-52, -200), (-108, -176), (-92, -136)], t, TOAD_D)
        glove(-82, -124, t, rot=70)

    # legs and flippers
    for hip, knee, ankle, far in (((-30, -104), (-58, -62), (-40, -16), True), ((30, -104), (62, -62), (46, -16), False)):
        hose([hip, knee, ankle], t, TOAD_D if far else TOAD)
        x = ankle[0]
        blob(spline([(x - 24, -8), (x - 12, -26), (x + 18, -28), (x + 48, -24), (x + 76, -20), (x + 86, -6), (x + 70, 2),
                     (x + 54, -4), (x + 40, 4), (x + 22, -3), (x + 6, 4), (x - 16, 3)], True, 6),
             TOAD_D if far else TOAD, t, 8)

    # body: a pear, with a pale belly
    body = spline([(0, -252), (-56, -230), (-90, -168), (-88, -112), (-44, -86), (32, -86), (88, -112), (94, -168),
                   (58, -230)], True, 10)
    blob(body, TOAD, t, 10)
    fill(spline([(6, -222), (-44, -196), (-58, -146), (-34, -104), (34, -102), (64, -144), (54, -196)], True, 8), BELLY, t)
    for wy in (-176, -150, -124):
        ink(spline([(-28, wy), (4, wy + 7), (36, wy)], False), t, 4, "#d6c58c")

    # the throat sac, blown up
    if blowing:
        sac = oval(74, -226, 80, 62, 40, wobble=0.03)
        blob(sac, "#ffd3c2", t, 9)
        fill(oval(40, -250, 20, 12, 14), "#fffdf2cc", t)
        for k in range(3):
            ink(spline([(52 + k * 26, -176), (62 + k * 26, -186), (60 + k * 26, -200)], False), t, 4, "#e59a86")

    # bow tie
    if not blowing:
        bt = t.at(26, -238, rot=8)
        blob([(-4, 0), (-34, -18), (-38, 0), (-34, 18)], RED, bt, 7)
        blob([(4, 0), (34, -18), (38, 0), (34, 18)], RED, bt, 7)
        blob(oval(0, 0, 9, 10, 14), "#f08a6c", bt, 6)

    # head: wide, with two eye bumps
    h = t.at(12, -306, rot=7 if blowing else 0)
    head = spline([(-126, 12), (-112, -38), (-80, -60), (-66, -100), (-32, -114), (-4, -94), (8, -70), (22, -94),
                   (50, -114), (86, -100), (98, -60), (128, -36), (142, 10), (112, 58), (40, 80), (-52, 78),
                   (-110, 54)], True, 10)
    blob(head, TOAD, h, 10)
    # darker jaw away from the light, and warts
    fill(spline([(140, 16), (112, 58), (40, 78), (-40, 76), (20, 60), (90, 44)], True, 6), TOAD_D + "b0", h)
    for wx, wy, wr in ((-94, -4, 9), (-74, 32, 6), (-104, 24, 5)):
        blob(oval(wx, wy, wr, wr * 0.9, 12), TOAD_D, h, 4)

    # eyes
    for ex in (-30, 52):
        if blowing:
            fill(oval(ex, -78, 27, 30, 24), TOAD_D, h)
            ink(spline([(ex - 24, -70), (ex, -92), (ex + 24, -70)], False), h, 8)
        else:
            blob(oval(ex, -78, 27, 31, 24), "#fffdf2", h, 7)
            pie_eye(ex + 7, -76, 13, 20, h)

    # mouth
    if blowing:
        ink(spline([(-60, 22), (10, 40), (84, 30), (118, 22)], False), h, 7)
        blob(oval(140, 22, 13, 17, 16), "#7a2438", h, 8)
        fill(oval(86, 8, 26, 16, 16), "#ff8f8f66", h)
    else:
        ink(spline([(-84, 6), (-40, 40), (40, 50), (104, 30), (128, 6)], False), h, 8)
        ink(spline([(-94, 0), (-84, 8), (-78, 18)], False), h, 6)
        fill(oval(-58, 6, 20, 12, 14), "#ff8f8f55", h)
    for nx in (104, 119):
        fill(oval(nx, -24, 3.5, 5, 8), INK, h)

    # a bowler hat, too small, between the eyes
    hat = h.at(8, -112, rot=-10)
    blob(spline([(-27, 0), (-28, -30), (-14, -48), (12, -48), (27, -30), (27, 0)], True, 6), "#2a2440", hat, 7)
    fill([(-27, -12), (27, -12), (27, -2), (-27, -2)], RED, hat)
    blob(spline([(-44, -2), (-20, -8), (20, -8), (44, -2), (40, 6), (0, 9), (-40, 6)], True, 5), "#2a2440", hat, 7)
    ink(spline([(-18, -38), (-10, -42), (0, -43)], False), hat, 4, "#8a84ad")

    # near arm and the wand
    if blowing:
        wand(184, -230, 196, -284, t, edge_on=True)
        hose([(52, -202), (124, -176), (180, -214)], t, TOAD)
        glove(186, -222, t, rot=-60)
        for dy in (-16, 0, 16):
            ink([(168, -284 + dy), (178, -284 + dy * 1.1)], t, 4, "#fffdf2aa")
    else:
        wand(132, -196, 168, -292, t)
        hose([(52, -202), (96, -158), (124, -184)], t, TOAD)
        glove(132, -192, t, rot=-50)


# ------------------------------------------------------------------ the sheet

def vnode(n):
    emit({"op": "add", "node": n, "in": "bg", "frame": 0})


emit({"op": "add", "layer": {"id": "bg", "kind": "vector", "name": "background"}})
vnode({"type": "rect", "x": 0, "y": 0, "w": W, "h": H,
       "fill": {"linear": {"from": [0, 0], "to": [0, H], "stops": [[0, "#22284a"], [1, "#13142a"]]}}})
vnode({"type": "ellipse", "cx": W * 0.6, "cy": H * 0.42, "rx": 780, "ry": 540,
       "fill": {"radial": {"center": [W * 0.6, H * 0.42], "radius": 780, "stops": [[0, "#3a4479"], [1, "#3a447900"]]}}})
vnode({"type": "path", "d": f"M0 {H - 160} Q{W / 2} {H - 190} {W} {H - 160} L{W} {H} L0 {H} Z", "fill": "#171a35"})
emit({"op": "set", "id": "bg", "effects": [{"noise": {"amount": 0.04, "size": 2.5, "seed": 3}}]})

emit({"op": "add", "layer": {"id": "art", "kind": "paint", "name": "art", "cels": [{"id": "art0", "frame": 0}]}})

root = T()
x0, step = 900, 160
for i, (name, c) in enumerate(COLOURS.items()):
    bubble(62, c, root.at(x0 + i * step, 160 + (10 if i % 2 else -6), rot=rng.uniform(-10, 10)))
bubble(62, None, root.at(x0 + 5 * step, 156), mood="bliss", rainbow=True)

# specials wear something: a crown, a fuse, a bolt, star eyes
sx0 = x0 + 60
# gold: a crown
g = root.at(sx0, 400)
bubble(56, COLOURS["cyan"], g)
blob([(-30, -48), (-36, -84), (-16, -66), (0, -92), (16, -66), (36, -84), (30, -48)], "#ffd447", g, 6)
# bomb: a lit fuse and a scowl
g = root.at(sx0 + step, 400)
bubble(56, COLOURS["rose"], g, mood="angry")
ink(spline([(4, -54), (10, -78), (30, -84)], False), g, 7, taper=False)
blob(star_pts(36, -86, 13), "#ffd447", g, 4)
# lightning: a bolt antenna
g = root.at(sx0 + 2 * step, 400)
bubble(56, COLOURS["purple"], g)
blob([(8, -104), (-18, -66), (-2, -66), (-10, -46), (20, -78), (4, -78)], "#fff27a", g, 5)
# bonus: star eyes
g = root.at(sx0 + 3 * step, 400)
bubble(56, COLOURS["mint"], g, mood="stars")

# about to pop: swollen and worried
g = root.at(sx0 + 4 * step + 30, 396)
bubble(66, COLOURS["amber"], g, mood="scared", squash=1.08)
blob(spline([(70, -56), (78, -40), (70, -30), (62, -40)], True, 5), "#bfeaff", g, 4)

# pressure sizes
for i, (r, cx) in enumerate(((100, 1040), (64, 1232), (42, 1358), (28, 1444))):
    bubble(r, COLOURS["amber" if i % 2 == 0 else "cyan"], root.at(cx, 700 + (100 - r) * 0.45))

# a pop: ink rays and droplets
g = root.at(1650, 720)
c = COLOURS["rose"]
for k in range(8):
    a = k * math.pi / 4 + 0.2
    r1, r2 = 46, 84 + (12 if k % 2 else 0)
    seg = [(r1 * math.cos(a), r1 * math.sin(a)), (r2 * math.cos(a), r2 * math.sin(a))]
    ink(seg, g, 15, shade(c, 0.3), taper=False, flat=True)
    ink(seg, g, 7, shade(c, 1.3), taper=False, flat=True)
    a2 = a + math.pi / 8
    rr = 8 if k % 2 else 12
    blob(oval(108 * math.cos(a2), 108 * math.sin(a2), rr, rr * 1.2, 12), c, g, 4, shade(c, 0.3))
blob(star_pts(0, 0, 26), "#fffdf2", g, 6)

# the blower, twice
blower(root.at(175, H - 120, s=1.1), "idle")
bl = root.at(540, H - 120, s=1.1)
blower(bl, "blow")
bubble(48, COLOURS["cyan"], bl.at(262, -286), mood="scared", squash=0.94)

emit({"op": "add", "layer": {"id": "labels", "kind": "vector", "name": "labels"}})
for text, x, y in (("COLOURS + RAINBOW", x0 + 2.5 * step, 252), ("GOLD", sx0, 480), ("BOMB", sx0 + step, 480),
                   ("LIGHTNING", sx0 + 2 * step, 480), ("BONUS", sx0 + 3 * step, 480),
                   ("ABOUT TO POP", sx0 + 4 * step + 30, 480), ("PRESSURE SIZES", 1240, 830), ("POP", 1650, 850),
                   ("IDLE", 190, H - 78), ("BLOW", 555, H - 78)):
    emit({"op": "add", "node": {"type": "text", "text": text, "font": "Bangers", "size": 28, "x": x, "y": y,
                                "align": "center", "tracking": 2, "fill": "#a9b0d6"}, "in": "labels", "frame": 0})

print("\n".join(OUT))
