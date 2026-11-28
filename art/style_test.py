#!/usr/bin/env python3
"""Popfinity style test: weird hand-inked rubber-hose cartoon.

Prints klad ops as JSON lines.  Build with art/build.sh.

Purpose: decide the look.  Focus: the blower (a llama in a bowler hat) blowing
a bubble.  Light: one key light from the top left, so highlights sit top left
and ink is heavier bottom right.

Everything is drawn back to front on one paint layer: a fill, then its ink.
"""
import json
import math
import random

W, H = 1800, 1300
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

WOOL = "#f5e9cc"
WOOL_D = "#d8c39a"
MUZZLE = "#fff8e6"
HOOF = "#5a3d36"
RED = "#d9503f"
GLOVE = "#fbf6e6"
PINK = "#f4a7a0"


def fluff(cx, cy, rx, ry, lobes, n=90, depth=0.11, start=0.0):
    """A scalloped woolly outline."""
    pts = []
    for i in range(n):
        a = start + 2 * math.pi * i / n
        k = 1 + depth * abs(math.sin(lobes * a / 2 + 0.4))
        pts.append((cx + rx * k * math.cos(a), cy + ry * k * math.sin(a)))
    return pts


def glove(x, y, t, rot=0.0):
    g = t.at(x, y, rot=rot)
    blob(spline([(-26, -10), (-18, -15), (-13, 20), (-22, 24), (-30, 8)], True, 5), GLOVE, g, 6)
    blob(spline([(-20, -6), (-14, -22), (2, -26), (12, -30), (22, -24), (30, -12), (30, 4), (22, 18), (4, 24),
                 (-14, 18)], True, 6), GLOVE, g, 7)
    ink(spline([(6, -24), (8, -14), (4, -6)], False), g, 4)
    ink(spline([(20, -20), (20, -10), (16, -2)], False), g, 4)


def wand(hx, hy, cx, cy, t, edge_on=False):
    """A plastic bubble wand: a long stick and a thin ring, wet with soap."""
    rx, ry = (15, 40) if edge_on else (38, 40)
    d = math.hypot(cx - hx, cy - hy)
    ux, uy = (cx - hx) / d, (cy - hy) / d
    stick = [(hx - ux * 34, hy - uy * 34), (cx - ux * ry * 0.98, cy - uy * ry * 0.98)]
    ink(stick, t, 19, INK, taper=False, flat=True)
    ink(stick, t, 8, RED, taper=False, flat=True)
    blob(oval(stick[0][0], stick[0][1], 8, 8, 12), RED, t, 5)
    ring = oval(cx, cy, rx, ry, 34, wobble=0.015)
    fill(ring, "#d6f4ffe0", t)
    # soap film swirls
    ink(spline([(cx - rx * 0.5, cy + 12), (cx - rx * 0.1, cy - 6), (cx + rx * 0.45, cy + 2)], False), t, 5, "#ff9ec4cc")
    ink(spline([(cx - rx * 0.4, cy + 24), (cx, cy + 12), (cx + rx * 0.4, cy + 20)], False), t, 4, "#9ff0c0cc")
    ink(spline([(cx - rx * 0.55, cy - 14), (cx - rx * 0.4, cy - 26), (cx - rx * 0.1, cy - 30)], False), t, 5, "#fffdf2")
    ink(ring, t, 15, INK, closed=True, flat=True)
    ink(ring, t, 6, RED, closed=True, flat=True)
    # drips
    for dx, ln in ((-rx * 0.3, 16), (rx * 0.25, 24)):
        x, y = cx + dx, cy + ry * 0.92
        blob(spline([(x - 4, y), (x + 4, y), (x + 5, y + ln * 0.6), (x, y + ln), (x - 5, y + ln * 0.6)], True, 5),
             "#c8f0ff", t, 4)


def blower(t, pose):
    blowing = pose == "blow"
    fill(oval(6, 4, 132, 16, 30), "#00000066", t)

    # far arm with a bucket of suds, behind the body
    hose([(-48, -200), (-96, -186), (-108, -134)], t, WOOL_D)
    b = t.at(-112, -72, rot=-4)
    ink(spline([(-26, -22), (0, -56), (26, -22)], False), b, 6, taper=False)
    blob(fluff(0, -26, 30, 15, 7, 50, 0.2), "#fffdf2", b, 6)
    blob([(-30, -22), (30, -22), (22, 30), (-22, 30)], "#7f93c4", b, 8)
    fill([(8, -20), (28, -20), (21, 28), (6, 28)], "#5f72a6", b)
    ink([(-27, -4), (26, -4)], b, 5, "#c9d4f0", taper=False)
    glove(-108, -126, t, rot=95)

    # legs and hooves
    for hip, knee, ankle, far in (((-30, -104), (-54, -62), (-38, -22), True), ((30, -104), (58, -62), (44, -22), False)):
        hose([hip, knee, ankle], t, WOOL_D if far else WOOL)
        x = ankle[0]
        blob(spline([(x - 20, -26), (x + 14, -30), (x + 40, -18), (x + 44, -2), (x + 20, 2), (x - 18, 2), (x - 24, -10)],
                    True, 6), HOOF, t, 8)
        ink([(x + 22, -20), (x + 24, 0)], t, 4, "#2c1c1a", taper=False)

    # tail, then the woolly body
    blob(fluff(-92, -196, 26, 22, 6, 40, 0.2), WOOL, t, 8)
    body = fluff(0, -166, 90, 76, 11, 110, 0.1)
    blob(body, WOOL, t, 10)
    fill([(86 * math.cos(a), -166 + 72 * math.sin(a)) for a in [(-0.4 + 2.2 * k / 14) for k in range(15)]]
         + [(86 * math.cos(a) - 26, -166 + 72 * math.sin(a) - 22) for a in [(1.8 - 2.2 * k / 14) for k in range(15)]],
         WOOL_D + "c0", t)
    for cx, cy in ((-36, -176), (10, -140), (-20, -122), (40, -182)):
        ink(spline([(cx - 12, cy), (cx, cy + 9), (cx + 12, cy)], False), t, 4, WOOL_D)

    # neck: long, leaning into the blow
    hx, hy, hrot = (78, -402, 12) if blowing else (40, -420, 0)
    neck = [(14, -218), (22 if not blowing else 34, -300), (hx - 16, hy + 26)]
    hose(neck, t, WOOL, 46)
    # wool collar where the neck leaves the body
    blob(fluff(16, -226, 44, 20, 7, 50, 0.22), WOOL, t, 8)
    bt = t.at(30, -232, rot=8)
    blob([(-4, 0), (-32, -17), (-36, 0), (-32, 17)], RED, bt, 7)
    blob([(4, 0), (32, -17), (36, 0), (32, 17)], RED, bt, 7)
    blob(oval(0, 0, 9, 10, 14), "#f08a6c", bt, 6)

    h = t.at(hx, hy, rot=hrot)
    # ears, behind the head
    for ex, tipx, tipy in ((-22, -44, -122), (6, 2, -132)):
        ear = spline([(ex - 12, -46), (tipx - 10, tipy + 30), (tipx, tipy), (tipx + 14, tipy + 34), (ex + 14, -48)], False, 8)
        blob(ear, WOOL, h, 8)
        fill(spline([(ex - 3, -56), (tipx - 3, tipy + 34), (tipx + 1, tipy + 16), (tipx + 7, tipy + 38), (ex + 6, -56)],
                    True, 6), PINK, h)
    # head and snout
    head = spline([(-42, -18), (-32, -50), (0, -62), (36, -54), (72, -40), (104, -26), (116, 2), (104, 30), (66, 42),
                   (20, 42), (-24, 32), (-44, 8)], True, 10)
    blob(head, WOOL, h, 10)
    fill(spline([(60, -30), (100, -22), (110, 4), (100, 28), (66, 38), (52, 6)], True, 8), MUZZLE, h)
    fill(spline([(-40, 10), (-22, 32), (20, 41), (62, 41), (20, 30), (-20, 18)], True, 6), WOOL_D + "b0", h)
    if blowing:
        # cheeks blown up like a balloon
        blob(oval(30, 14, 46, 36, 30, wobble=0.03), "#ffd9c8", h, 9)
        fill(oval(14, 0, 14, 9, 12), "#fffdf2cc", h)
        fill(oval(40, 26, 22, 12, 14), "#ff8f8f70", h)
        for ex in (10, 46):
            ink(spline([(ex - 17, -24), (ex, -42), (ex + 17, -24)], False), h, 8)
        blob(oval(116, 6, 11, 15, 16), "#7a2438", h, 8)
    else:
        for ex in (10, 46):
            blob(oval(ex, -30, 17, 22, 22), "#fffdf2", h, 7)
            pie_eye(ex + 6, -23, 7, 11, h)
            # heavy lids: a llama looks down its nose at you
            lid = [(ex + 18 * math.cos(a), -30 + 23 * math.sin(a)) for a in [math.pi + 0.5 + (math.pi - 1.0) * k / 12
                                                                              for k in range(13)]]
            fill(lid, WOOL_D, h)
            ink([lid[0], lid[-1]], h, 6, taper=False)
        for k in range(3):
            ink([(60 + k * 3, -36 + k * 5), (72 + k * 3, -42 + k * 6)], h, 3.5)
        # split lip, smug mouth, buck teeth
        blob([(78, 26), (98, 24), (98, 40), (78, 42)], "#fffdf2", h, 5)
        ink([(88, 26), (88, 40)], h, 3, taper=False)
        ink(spline([(108, 2), (104, 16), (98, 24), (60, 30), (30, 22)], False), h, 8)
        fill(oval(24, 12, 16, 10, 12), "#ff8f8f60", h)
    for nx, ny in ((96, -12), (108, -8)):
        ink([(nx, ny), (nx + 4, ny + 7)], h, 5, taper=False)
    # a tuft of wool on top, and a bowler too small for it
    blob(fluff(-6, -62, 30, 20, 6, 40, 0.24), WOOL, h, 8)
    hat = h.at(-4, -78, rot=-12)
    blob(spline([(-25, 0), (-26, -28), (-13, -44), (11, -44), (25, -28), (25, 0)], True, 6), "#2a2440", hat, 7)
    fill([(-25, -11), (25, -11), (25, -2), (-25, -2)], RED, hat)
    blob(spline([(-42, -2), (-20, -8), (20, -8), (42, -2), (38, 6), (0, 9), (-38, 6)], True, 5), "#2a2440", hat, 7)
    ink(spline([(-17, -35), (-9, -39), (0, -40)], False), hat, 4, "#8a84ad")

    # near arm and the wand
    if blowing:
        tip = h.pt((116, 6))
        local = ((tip[0] - t.pt((0, 0))[0]) / t.scale(), (tip[1] - t.pt((0, 0))[1]) / t.scale())
        cx, cy = local[0] + 34, local[1] + 2
        wand(cx - 6, cy + 86, cx, cy, t, edge_on=True)
        hose([(50, -200), (128, -214), (cx - 12, cy + 96)], t, WOOL)
        glove(cx - 8, cy + 86, t, rot=-70)
        for dy in (-14, 0, 14):
            ink([(cx - 30, cy + dy), (cx - 20, cy + dy * 1.1)], t, 4, "#fffdf2aa")
        return cx, cy
    wand(126, -190, 190, -318, t)
    hose([(50, -200), (92, -150), (120, -180)], t, WOOL)
    glove(126, -186, t, rot=-60)
    # two tiny bubbles drifting off the wand
    for bx, by, br in ((238, -372, 13), (262, -330, 8)):
        fill(oval(bx, by, br, br, 14), "#3fc4eecc", t)
        fill(oval(bx - br * 0.35, by - br * 0.35, br * 0.25, br * 0.25, 8), "#fffdf2", t)
        ink(oval(bx, by, br, br, 14), t, 4, shade("#3fc4ee", 0.3), closed=True)
    return None


# ------------------------------------------------------------------ hoops

def hoop(t, colour, charges, emblem=None, half="both", ry=74.0):
    """A gate seen edge-on.  Draw the back half, the bubble, then the front half."""
    rx = ry * 0.36
    if half in ("both", "back"):
        back = [(rx * math.cos(a), ry * math.sin(a)) for a in [math.pi / 2 + math.pi * k / 20 for k in range(21)]]
        ink(back, t, 19, INK, taper=False, flat=True)
        ink(back, t, 9, shade(colour, 0.72), taper=False, flat=True)
    if half in ("both", "front"):
        front = [(rx * math.cos(a), ry * math.sin(a)) for a in [-math.pi / 2 + math.pi * k / 20 for k in range(21)]]
        ink(front, t, 21, INK, taper=False, flat=True)
        ink(front, t, 11, colour, taper=False, flat=True)
        for k in range(1, 20, 4):  # candy stripes
            ink(front[k:k + 2], t, 11, "#fffdf2", taper=False, flat=True)
        # a clasp on top with the hoop's emblem, charge pips underneath
        blob(oval(0, -ry - 2, 13, 11, 14), colour, t, 6)
        if emblem:
            emblem(t.at(0, -ry - 30))
        for k in range(charges):
            x = (k - (charges - 1) / 2) * 17
            blob(oval(x, ry + 24, 6, 6, 10), "#fff27a", t, 4)


def crown(t):
    blob([(-17, 10), (-21, -12), (-9, -1), (0, -17), (9, -1), (21, -12), (17, 10)], "#ffd447", t, 5)


def drop(t):
    blob(spline([(0, -16), (11, 2), (0, 13), (-11, 2)], True, 6), COLOURS["rose"], t, 5)


def pump(t):
    for sx in (-1, 1):
        blob([(sx * 4, 0), (sx * 20, -11), (sx * 20, 11)], "#fffdf2", t, 5)


# ------------------------------------------------------------------ sprites for the game

import sys

if len(sys.argv) > 1 and sys.argv[1] in ("llama-idle", "llama-blow"):
    # One pose alone on a clear canvas, at twice the size it is shown.
    # Feet at 190,590 in sprite units; the canvas is 520 x 620 units.
    emit({"op": "add", "layer": {"id": "art", "kind": "paint", "name": "art", "cels": [{"id": "art0", "frame": 0}]}})
    at = blower(T(190 * 2, 590 * 2, 2.0), sys.argv[1].split("-")[1])
    if at:
        print(json.dumps({"wand": [190 + at[0], 590 + at[1]]}), file=sys.stderr)
    print("\n".join(OUT))
    raise SystemExit


# ------------------------------------------------------------------ the sheet

def vnode(n):
    emit({"op": "add", "node": n, "in": "bg", "frame": 0})


FLOOR = H - 170
emit({"op": "add", "layer": {"id": "bg", "kind": "vector", "name": "background"}})
vnode({"type": "rect", "x": 0, "y": 0, "w": W, "h": H,
       "fill": {"linear": {"from": [0, 0], "to": [0, H], "stops": [[0, "#22284a"], [1, "#13142a"]]}}})
vnode({"type": "ellipse", "cx": W * 0.6, "cy": H * 0.42, "rx": 800, "ry": 600,
       "fill": {"radial": {"center": [W * 0.6, H * 0.42], "radius": 800, "stops": [[0, "#3a4479"], [1, "#3a447900"]]}}})
vnode({"type": "path", "d": f"M0 {FLOOR} Q{W / 2} {FLOOR - 30} {W} {FLOOR} L{W} {H} L0 {H} Z", "fill": "#171a35"})
emit({"op": "set", "id": "bg", "effects": [{"noise": {"amount": 0.04, "size": 2.5, "seed": 3}}]})

emit({"op": "add", "layer": {"id": "art", "kind": "paint", "name": "art", "cels": [{"id": "art0", "frame": 0}]}})

root = T()
x0, step = 900, 160
for i, (name, c) in enumerate(COLOURS.items()):
    bubble(62, c, root.at(x0 + i * step, 150 + (10 if i % 2 else -6), rot=rng.uniform(-10, 10)))
bubble(62, None, root.at(x0 + 5 * step, 146), mood="bliss", rainbow=True)

# specials wear something: a crown, a fuse, a bolt, star eyes
sx0 = x0 + 60
g = root.at(sx0, 390)
bubble(56, COLOURS["cyan"], g)
blob([(-30, -48), (-36, -84), (-16, -66), (0, -92), (16, -66), (36, -84), (30, -48)], "#ffd447", g, 6)
g = root.at(sx0 + step, 390)
bubble(56, COLOURS["rose"], g, mood="angry")
ink(spline([(4, -54), (10, -78), (30, -84)], False), g, 7, taper=False)
blob(star_pts(36, -86, 13), "#ffd447", g, 4)
g = root.at(sx0 + 2 * step, 390)
bubble(56, COLOURS["purple"], g)
blob([(8, -104), (-18, -66), (-2, -66), (-10, -46), (20, -78), (4, -78)], "#fff27a", g, 5)
g = root.at(sx0 + 3 * step, 390)
bubble(56, COLOURS["mint"], g, mood="stars")
g = root.at(sx0 + 4 * step + 30, 386)
bubble(66, COLOURS["amber"], g, mood="scared", squash=1.08)
blob(spline([(70, -56), (78, -40), (70, -30), (62, -40)], True, 5), "#bfeaff", g, 4)

# pressure sizes
for i, (r, cx) in enumerate(((92, 1000), (60, 1180), (40, 1298), (27, 1380))):
    bubble(r, COLOURS["amber" if i % 2 == 0 else "cyan"], root.at(cx, 650 + (92 - r) * 0.45))

# a pop: ink rays and droplets
g = root.at(1630, 650, s=0.85)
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

# hoops: a bubble goes in plain and comes out changed
def hoop_demo(x, y, colour, charges, emblem, before, after, mid=None):
    g = root.at(x, y)
    hoop(g, colour, charges, emblem, half="back")
    for k in (-1, 0, 1):  # speed lines
        ink([(-150, k * 14), (-128 - abs(k) * 8, k * 14)], g, 4, "#fffdf2aa")
    before(g.at(-84, 0))
    if mid:
        mid(g.at(2, 0))
    hoop(g, colour, charges, emblem, half="front")
    after(g.at(96, 0))


def crowned(t):
    bubble(36, COLOURS["cyan"], t, mood="stars")
    blob([(-19, -31), (-23, -54), (-10, -42), (0, -59), (10, -42), (23, -54), (19, -31)], "#ffd447", t, 5)


hy = 960
hoop_demo(960, hy, "#ffd447", 3, crown, lambda t: bubble(34, COLOURS["cyan"], t), crowned)
hoop_demo(1270, hy, COLOURS["rose"], 5, drop, lambda t: bubble(34, COLOURS["cyan"], t),
          lambda t: bubble(34, COLOURS["rose"], t))
hoop_demo(1580, hy, COLOURS["mint"], 4, pump, lambda t: bubble(26, COLOURS["purple"], t),
          lambda t: bubble(50, COLOURS["purple"], t.at(8, 0)))

# the blower, twice
blower(root.at(165, FLOOR + 50, s=1.08), "idle")
bl = root.at(500, FLOOR + 50, s=1.08)
cx, cy = blower(bl, "blow")
bubble(46, COLOURS["cyan"], bl.at(cx + 58, cy), mood="scared", squash=0.94)

emit({"op": "add", "layer": {"id": "labels", "kind": "vector", "name": "labels"}})
for text, x, y in (("COLOURS + RAINBOW", x0 + 2.5 * step, 242), ("GOLD", sx0, 470), ("BOMB", sx0 + step, 470),
                   ("LIGHTNING", sx0 + 2 * step, 470), ("BONUS", sx0 + 3 * step, 470),
                   ("ABOUT TO POP", sx0 + 4 * step + 30, 470), ("PRESSURE SIZES", 1180, 770), ("POP", 1630, 770),
                   ("GILDING HOOP", 960, 1090), ("PAINT HOOP", 1270, 1090), ("PUMP HOOP", 1580, 1090),
                   ("IDLE", 180, FLOOR + 92), ("BLOW", 515, FLOOR + 92)):
    emit({"op": "add", "node": {"type": "text", "text": text, "font": "Bangers", "size": 28, "x": x, "y": y,
                                "align": "center", "tracking": 2, "fill": "#a9b0d6"}, "in": "labels", "frame": 0})

print("\n".join(OUT))
