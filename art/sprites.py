#!/usr/bin/env python3
"""Popfinity's game sprites, drawn with klad: every bubble, coin, spike, gadget, hoop and machine part.

  python3 sprites.py bubbles            ops for the bubble atlas, to stdout
  python3 sprites.py things <meta.json> ops for everything else; writes where each sprite sits

Bubble atlas: one cell per colour, mood and power.  Column = colour * 2 + (1 if scared), row = power; colour 0 is clear and 6 the rainbow.
Needs shapely for the shading (pip install shapely).  Build with art/build.sh.
"""
import json
import math
import sys

from shapely.affinity import rotate as sh_rotate
from shapely.affinity import translate as sh_translate
from shapely.geometry import Point, Polygon
from shapely.geometry import box as sh_box

from kit import INK, OUT, RAINBOW, T, blob, bubble_face, emit, fill, ink, oval, pie_eye, rng, shade, spline, star_pts

COLOURS = ["#dfeaf7", "#3fc4ee", "#5fd98a", "#a877f2", "#ffab3d", "#ff6a9c"]  # clear first
RAINBOW_INDEX = len(COLOURS)
POWERS = ["normal", "gold", "bonus", "bomb", "lightning", "heart", "ghost", "clock", "magnet", "twin"]
CELL, R = 264, 62


# ------------------------------------------------------------------ geometry

def dens(pts, per=7):
    """Straight edges cut into short steps, so the brush has something to wobble along."""
    out = []
    n = len(pts)
    for i in range(n):
        a, b = pts[i], pts[(i + 1) % n]
        for k in range(per):
            out.append((a[0] + (b[0] - a[0]) * k / per, a[1] + (b[1] - a[1]) * k / per))
    return out


def cubic(p0, p1, p2, p3, n=12):
    out = []
    for k in range(n):
        t = k / n
        u = 1 - t
        out.append(tuple(u ** 3 * p0[a] + 3 * u * u * t * p1[a] + 3 * u * t * t * p2[a] + t ** 3 * p3[a] for a in (0, 1)))
    return out


def quad(p0, p1, p2, n=8):
    return cubic(p0, tuple(p0[a] + 2 / 3 * (p1[a] - p0[a]) for a in (0, 1)),
                 tuple(p2[a] + 2 / 3 * (p1[a] - p2[a]) for a in (0, 1)), p2, n)


def arc(cx, cy, r, a0, a1, n=16, ry=None):
    ry = r if ry is None else ry
    return [(cx + r * math.cos(a0 + (a1 - a0) * k / n), cy + ry * math.sin(a0 + (a1 - a0) * k / n)) for k in range(n + 1)]


def clockwise(pts):
    """Outlines run clockwise on screen, which is what the brush's weighting expects."""
    area = sum(pts[i][0] * pts[(i + 1) % len(pts)][1] - pts[(i + 1) % len(pts)][0] * pts[i][1] for i in range(len(pts)))
    return pts if area > 0 else pts[::-1]


def rrect(x, y, w, h, r, per=5):
    pts = []
    for cx, cy, a0 in ((x + w - r, y + r, -math.pi / 2), (x + w - r, y + h - r, 0), (x + r, y + h - r, math.pi / 2),
                       (x + r, y + r, math.pi)):
        pts += arc(cx, cy, r, a0, a0 + math.pi / 2, per)
    return dens(pts, 3)


def polys(geom, depth=0):
    """Whatever shapely returned, as rings without holes: a piece with a hole is cut in two through it."""
    if geom.is_empty:
        return []
    out = []
    for p in getattr(geom, "geoms", [geom]):
        if p.geom_type != "Polygon" or p.area < 1:
            continue
        if not p.interiors or depth > 6:
            out.append(list(p.exterior.coords)[:-1])
            continue
        x = Polygon(p.interiors[0]).centroid.x
        x0, y0, x1, y1 = p.bounds
        out += polys(p.intersection(sh_box(x0 - 1, y0 - 1, x, y1 + 1)), depth + 1)
        out += polys(p.intersection(sh_box(x, y0 - 1, x1 + 1, y1 + 1)), depth + 1)
    return out


def scaled(pts, r):
    return [(x * r, y * r) for x, y in pts]


def outline(power, r):
    if power == "gold":
        pts = dens(scaled([(-0.62, -1.0), (0.62, -1.0), (1.12, -0.38), (0, 1.14), (-1.12, -0.38)], r))
    elif power == "bonus":
        pts = dens(scaled([((1.34 if i % 2 == 0 else 0.74) * math.cos(-math.pi / 2 + i * math.pi / 5),
                            (1.34 if i % 2 == 0 else 0.74) * math.sin(-math.pi / 2 + i * math.pi / 5) + 0.08)
                           for i in range(10)], r), 5)
    elif power == "bomb":
        pts = oval(0, 0.08 * r, r, r, 44, wobble=0.015)
    elif power == "lightning":
        pts = dens(scaled([(0.05, -1.25), (0.72, -1.25), (0.3, -0.3), (0.95, -0.3), (-0.45, 1.3), (-0.08, 0.26),
                           (-0.92, 0.26)], r), 6)
    elif power == "heart":
        p = lambda x, y: (x * r, y * r)
        pts = (cubic(p(0, 1.12), p(-0.5, 0.7), p(-1.25, 0.2), p(-1.2, -0.4))
               + cubic(p(-1.2, -0.4), p(-1.16, -1.02), p(-0.36, -1.2), p(0, -0.56))
               + cubic(p(0, -0.56), p(0.36, -1.2), p(1.16, -1.02), p(1.2, -0.4))
               + cubic(p(1.2, -0.4), p(1.25, 0.2), p(0.5, 0.7), p(0, 1.12)))
    elif power == "ghost":
        p = lambda x, y: (x * r, y * r)
        pts = (dens([p(-0.95, 1.0), p(-0.95, -0.2)], 6)[:6]
               + cubic(p(-0.95, -0.2), p(-0.95, -1.45), p(0.95, -1.45), p(0.95, -0.2), 20)
               + dens([p(0.95, -0.2), p(0.95, 1.0)], 6)[:6]
               + quad(p(0.95, 1.0), p(0.72, 0.6), p(0.48, 1.0)) + quad(p(0.48, 1.0), p(0.24, 1.4), p(0, 1.0))
               + quad(p(0, 1.0), p(-0.24, 0.6), p(-0.48, 1.0)) + quad(p(-0.48, 1.0), p(-0.72, 1.4), p(-0.95, 1.0)))
    elif power == "magnet":
        o, i = 1.12 * r, 0.42 * r
        pts = (dens([(-o, 1.1 * r), (-o, -0.1 * r)], 6)[:6] + arc(0, -0.1 * r, o, math.pi, 2 * math.pi, 22)
               + dens([(o, -0.1 * r), (o, 1.1 * r)], 6)[:6] + dens([(o, 1.1 * r), (i, 1.1 * r)], 4)[:4]
               + dens([(i, 1.1 * r), (i, -0.1 * r)], 6)[:6] + arc(0, -0.1 * r, i, 0, -math.pi, 12)
               + dens([(-i, -0.1 * r), (-i, 1.1 * r)], 6)[:6] + dens([(-i, 1.1 * r), (-o, 1.1 * r)], 4)[:4])
    elif power == "twin":
        u = Point(-0.5 * r, 0).buffer(0.74 * r, 24).union(Point(0.5 * r, 0).buffer(0.74 * r, 24))
        pts = list(u.exterior.coords)[:-1]
    elif power == "clock":
        pts = oval(0, 0.1 * r, 0.96 * r, 0.96 * r, 44, wobble=0.012)
    else:
        pts = oval(0, 0, r, r, 44, wobble=0.022)
    if power in ROUND:
        # soap has no corners: points are rounded off, notches filled in, and thin shapes puffed up
        cut, puff, fill_in = ROUND[power]
        g = Polygon(pts).buffer(0).buffer(-cut * r, 10).buffer((cut + puff) * r, 10).buffer(fill_in * r, 10).buffer(-fill_in * r, 10)
        g = max(getattr(g, "geoms", [g]), key=lambda p: p.area)
        ring = g.exterior
        n = max(48, int(ring.length / (r * 0.09)))
        pts = [ring.interpolate(k / n, normalized=True).coords[0] for k in range(n)]
    return clockwise(pts)


# how far each shape's points are rounded off, how much it is puffed up, and how far its notches are filled (in r)
ROUND = {"gold": (0.2, 0.0, 0.1), "bonus": (0.16, 0.03, 0.16), "lightning": (0.04, 0.13, 0.07), "magnet": (0.14, 0.0, 0.0),
         "ghost": (0.1, 0.0, 0.08), "twin": (0.0, 0.0, 0.16), "heart": (0.05, 0.0, 0.1)}

FACE = {"normal": (0, 0, 1), "gold": (0, -0.2, 0.82), "bonus": (0, 0.05, 0.72), "bomb": (0, 0.08, 0.95),
        "lightning": (0.0, -0.1, 0.58), "heart": (0, -0.12, 0.85), "ghost": (0, -0.2, 0.9), "clock": (0, 0.1, 0.8),
        "magnet": (0, -0.62, 0.52), "twin": (-0.5, 0, 0.6)}
SHINE = {"magnet": (-0.7, -0.74, 0.55), "lightning": (0.3, -0.95, 0.5), "twin": (-0.82, -0.36, 0.6),
         "bonus": (-0.2, -0.62, 0.6), "gold": (-0.5, -0.68, 0.6), "heart": (-0.6, -0.5, 0.8), "ghost": (-0.42, -0.62, 0.9)}


def power_bubble(r, colour, power, mood, t):
    """One bubble around 0,0; colour is 0 (clear) to 5, or 6 for the rainbow.  A power bubble has the shape of its power."""
    rainbow = colour == RAINBOW_INDEX
    clear = colour == 0
    hexc = "#ffe45c" if rainbow else COLOURS[colour]
    lw = max(3.5, r * 0.07)
    body = outline(power, r)
    shape = Polygon(body).buffer(0)

    if power == "clock":  # bells, hammer and feet behind the dial
        for sx in (-1, 1):
            ink([(sx * 0.5 * r, 0.9 * r), (sx * 0.78 * r, 1.26 * r)], t, lw * 2.2, INK, taper=False, flat=True)
            blob(oval(sx * 0.62 * r, -0.86 * r, 0.36 * r, 0.26 * r, 18), "#ffd447", t.at(0, 0, rot=0), lw * 0.9)
        blob(oval(0, -1.12 * r, 0.14 * r, 0.14 * r, 12), "#d9503f", t, lw * 0.8)

    # soap film: a clear middle, colour gathering towards the edge
    def rim(width, colour):
        for part in polys(shape.difference(shape.buffer(-width * r))):
            fill(part, colour, t)

    if rainbow:
        n = len(RAINBOW)
        for i, c in enumerate(RAINBOW):
            a = -1.5 * r + 3 * r * i / n
            band = sh_rotate(sh_box(a, -3 * r, a + 3 * r / n + 0.5, 3 * r), 0.5, origin=(0, 0), use_radians=True)
            for part in polys(shape.intersection(band)):
                fill(part, c + "74", t)
            for part in polys(shape.difference(shape.buffer(-0.16 * r)).intersection(band)):
                fill(part, c + "b0", t)
        edge = "#fffdf2"
    else:
        # a clear bubble is almost nothing but its rim
        fill(body, shade(hexc, 1.3) + ("26" if clear else "6c"), t)
        rim(0.3, hexc + ("1c" if clear else "40"))
        rim(0.17, hexc + ("38" if clear else "70"))
        rim(0.08, shade(hexc, 0.85) + ("70" if clear else "90"))
        edge = shade(hexc, 0.8 if clear else 0.62)

    # the film's oily colours, swimming just inside the edge, and light coming through at the bottom right
    def sheen(inset, lo, hi, colour, size):
        for ring in polys(shape.buffer(-inset * r)):
            run = []
            for x, y in ring + ring[:1]:
                a = math.degrees(math.atan2(y, x))
                if lo <= a <= hi:
                    run.append((x, y))
                else:
                    if len(run) >= 3:
                        ink(run, t, size, colour, weight=False)
                    run = []
            if len(run) >= 3:
                ink(run, t, size, colour, weight=False)

    sheen(0.13, -80, -15, "#ff9ad5c0", r * 0.075)
    sheen(0.2, -65, -25, "#fff3a8b0", r * 0.05)
    sheen(0.13, 105, 170, "#9af0ffc0", r * 0.075)
    sheen(0.12, 20, 75, "#fffdf2d8", r * 0.07)

    # an old cartoon window-pane highlight, top left
    hx, hy, hk = SHINE.get(power, (-0.42, -0.44, 1))
    hl = t.at(hx * r, hy * r, s=hk, rot=-38)
    fill(spline([(-0.2 * r, -0.13 * r), (0.2 * r, -0.17 * r), (0.24 * r, 0.1 * r), (-0.22 * r, 0.15 * r)], True, 6),
         "#fffdf2ee", hl)
    bar = shade(hexc, 1.1)
    ink([(0.0, -0.17 * r), (0.01 * r, 0.14 * r)], hl, max(3, r * 0.045), bar, taper=False, flat=True)
    ink([(-0.22 * r, 0.0), (0.23 * r, -0.02 * r)], hl, max(3, r * 0.045), bar, taper=False, flat=True)

    fill(oval(0.2 * r, 0.26 * r, 0.09 * r, 0.06 * r, 10), "#fffdf2c0", hl)

    look = "scared" if mood == "scared" else "bliss" if rainbow else "stars" if power == "bonus" else \
        "angry" if power == "bomb" else "calm"
    fx, fy, fk = FACE[power]
    for cx in ((fx, -fx) if power == "twin" else (fx,)):
        bubble_face(r, t.at(cx * r, fy * r, s=fk), look)

    if power == "gold":  # facets
        facet = shade(hexc, 0.45)
        ink(scaled([(-1.08, -0.38), (1.08, -0.38)], r), t, lw * 0.55, facet, taper=False, flat=True)
        ink(scaled([(-0.6, -0.96), (-0.4, -0.38), (0, 1.06)], r), t, lw * 0.55, facet, taper=False, flat=True)
        ink(scaled([(0.6, -0.96), (0.4, -0.38), (0, 1.06)], r), t, lw * 0.55, facet, taper=False, flat=True)
    ink(body, t, lw, edge, closed=True)

    if power == "bomb":
        blob(rrect(-0.3 * r, -1.2 * r, 0.6 * r, 0.3 * r, 0.06 * r), "#4a4468", t, lw * 0.9)
        ink(spline(scaled([(0.04, -1.2), (0.12, -1.5), (0.52, -1.6)], r), False), t, lw * 0.9)
        blob(star_pts(0.62 * r, -1.62 * r, 0.27 * r), "#ffd447", t, lw * 0.65)
    elif power == "clock":
        for k in range(4):
            a = k * math.pi / 2
            ink([(math.cos(a) * 0.72 * r, 0.1 * r + math.sin(a) * 0.72 * r), (math.cos(a) * 0.85 * r, 0.1 * r + math.sin(a) * 0.85 * r)],
                t, lw * 0.7, taper=False, flat=True)
        ink(scaled([(0, 0.78), (0, 0.56), (0.2, 0.62)], r), t, lw * 0.9, taper=False, flat=True)
    elif power == "magnet":
        for sx in (-1, 1):
            x0 = 0.42 * r if sx > 0 else -1.12 * r
            blob(rrect(x0, 0.72 * r, 0.7 * r, 0.4 * r, 0.14 * r), "#f4ead0", t, lw * 0.9)


# ------------------------------------------------------------------ things

def disc(cx, cy, r, colour, t, size=5.0, n=None, wobble=0.012):
    blob(oval(cx, cy, r, r, n or max(14, int(r * 0.9)), wobble=wobble), colour, t, size)


def line(pts, t, size, colour=INK):
    ink(pts, t, size, colour, taper=False, flat=True)


def medal(metal, gem):
    """A plate bolted onto the machine for each one built past the Quantum Bubbler."""
    def draw(t):
        fill(star_pts(0, 0, 27), INK, t)
        fill(star_pts(0, 0, 22), metal, t)
        disc(0, 0, 11, gem, t, 4)
        fill(oval(-4, -5, 3.4, 2, 10), "#fffdf2dd", t.at(0, 0, rot=-35))
    return draw


def coin(metal):
    def draw(t):
        disc(0, 0, 20, metal, t, 5)
        line(oval(0, 0, 12.5, 12.5, 22), t, 2.6, shade(metal, 0.62))
        fill(star_pts(0, 0.5, 7), shade(metal, 0.62), t)
        fill(oval(-7, -8, 4, 2.4, 10), "#fffdf2cc", t.at(0, 0, rot=-35))
    return draw


SPIKE_LOOK = [("#b9824a", "#e0c08c"), ("#9aa3b8", "#d9503f"), ("#c9d2e3", "#d9503f"), ("#ffd447", "#fff3a8"), ("#7fe6ff", "#ffffff")]
WALL_LOOK = ["#6b4a2e", "#3a2440", "#3a3f58", "#6b4a1c", "#24406b"]


def spike(level, alt):
    def draw(t):
        colour = SPIKE_LOOK[level][alt]
        if level == 2:  # a saw tooth leans
            pts = dens([(15, -19), (-15, -12), (15, 19)], 6)
        elif level == 4:  # a cut diamond point
            pts = dens([(15, -19), (0, -15), (-15, 0), (0, 15), (15, 19)], 5)
        else:
            pts = dens([(15, -19), (-15, 0), (15, 19)], 6)
        blob(clockwise(pts), colour, t, 4.5)
        if level == 0:  # wood grain
            line([(8, -8), (-4, -1)], t, 2, shade(colour, 0.6))
            line([(10, 6), (0, 3)], t, 2, shade(colour, 0.6))
        elif level == 4:
            line([(0, -15), (4, 0), (0, 15)], t, 2, shade(colour, 0.7))
            fill(star_pts(-4, -3, 4), "#ffffff", t)
        else:
            fill(dens([(9, -10), (-6, -1), (9, -3)], 3), "#fffdf2aa", t)
    return draw


def wall(level):
    def draw(t):
        blob(rrect(-14, -58, 28, 116, 6), WALL_LOOK[level], t, 5)
        for y in (-40, 0, 40):
            disc(0, y, 3.2, shade(WALL_LOOK[level], 1.5), t, 2.5, 10)
    return draw


def fan_body(t):
    disc(0, 0, 32, "#3f9bb0", t, 5.5)
    line(oval(0, 0, 25, 25, 30), t, 2.5, "#2c7486")


def dumb_stand(t):
    """The dumb fan is a table fan: a neck and a heavy foot, drawn around the middle of its head."""
    blob([(-6, 20), (6, 20), (8, 50), (-8, 50)], "#8d93a8", t, 4.5)
    blob(spline([(-30, 60), (-26, 48), (0, 45), (26, 48), (30, 60), (0, 63)], True, 6), "#6f7590", t, 5)
    fill(oval(-10, 51, 12, 2.6, 12), "#c9cee0aa", t)


def dumb_blades(t):
    """Four fat paddles, each leaning into the turn."""
    for k in range(4):
        b = t.at(0, 0, rot=k * 90)
        blade = spline([(5, -6), (10, -26), (24, -35), (36, -26), (34, -10), (20, 0), (8, 5)], True, 8)
        blob(blade, "#f2622e", b, 4.5)
        fill(spline([(14, -22), (24, -29), (31, -23), (22, -18)], True, 6), "#ff8a55", b)


def dumb_hub(t):
    """The hub the blades turn on, and the fan's face: cross-eyed, tongue out."""
    blob(oval(4.5, 15, 4.6, 6.5, 14), "#ff6a9c", t, 2.6)
    disc(0, 0, 15.5, "#fffdf2", t, 4.5)


def fan_blades(t):
    for k in range(3):
        b = t.at(0, 0, rot=k * 120)
        blob(oval(13, 0, 13, 7, 16), "#f4ead0", b.at(0, 0, rot=22), 3.5)
    disc(0, 0, 6, "#d9503f", t, 4, 12)


def fan_arrow(t):
    blob(dens([(-8, -12), (8, 0), (-8, 12)], 4), "#fff27a", t, 4.5)


def bumper(lit):
    def draw(t):
        disc(0, 0, 34, "#d9503f", t, 5.5)
        disc(0, 0, 22.5, "#f4ead0", t, 4)
        disc(0, 0, 11.5, "#fff27a" if lit else "#d9503f", t, 4)
        fill(oval(-17, -20, 7, 3.5, 10), "#fffdf2aa", t.at(0, 0, rot=-40))
    return draw


def plank(t):
    blob(rrect(-85, -8, 170, 16, 5), "#b9824a", t, 5)
    line([(-70, -2), (-20, -3), (52, -1)], t, 2.2, "#7a4f28")
    line([(-44, 3), (10, 4), (72, 3)], t, 2.2, "#7a4f28")
    for sx in (-1, 1):
        disc(sx * 76, 0, 3.5, "#f4ead0", t, 2.6, 10)


def zone(radius, tint, edge):
    def draw(t):
        fill(oval(0, 0, radius, radius, 60), tint, t)
        n = 26
        for k in range(n):
            a0 = 2 * math.pi * k / n
            line(arc(0, 0, radius, a0, a0 + 2 * math.pi / n * 0.45, 4), t, 3, edge)
    return draw


def vortex_swirl(t):
    for arm in range(3):
        pts = []
        for k in range(40):
            f = k / 39
            a = arm * 2.094 + f * 4.2
            rr = 12 + f * 136
            pts.append((math.cos(a) * rr, math.sin(a) * rr))
        ink(pts, t, 6, "#c9b8ffaa", weight=False)


def vortex_core(t):
    disc(0, 0, 13, "#a877f2", t, 5, 14)
    line(arc(0, 0, 6, 0.4, 4.4, 10), t, 2.5, "#e3d8ff")


def lamp_sun(t):
    for k in range(8):
        a = k * math.pi / 4
        pts = [(math.cos(a) * 24, math.sin(a) * 24), (math.cos(a) * 35, math.sin(a) * 35)]
        line(pts, t, 8)
        line(pts, t, 3.5, "#ffe45c")
    disc(0, 0, 18, "#ffe45c", t, 5)


def flake(t):
    for size, colour in ((9.5, INK), (4.5, "#e8f8ff")):
        for k in range(3):
            a = k * math.pi / 3
            c, s = math.cos(a), math.sin(a)
            line([(-24 * c, -24 * s), (24 * c, 24 * s)], t, size, colour)
            for end in (-1, 1):
                bx, by = end * 15 * c, end * 15 * s
                for side in (-1, 1):
                    line([(bx, by), (bx + end * 7 * c - side * 7 * s, by + end * 7 * s + side * 7 * c)], t, size * 0.8, colour)


def cactus(t):
    for k in range(10):
        a = k * math.pi / 5 + 0.2
        line([(math.cos(a) * 14, math.sin(a) * 22), (math.cos(a) * 27, math.sin(a) * 36)], t, 3)
    blob(rrect(-16, -26, 32, 52, 15), "#4fae7a", t, 5)
    line([(-6, -20), (-7, 18)], t, 2.2, "#368259")
    line([(6, -20), (7, 18)], t, 2.2, "#368259")
    disc(3, -27, 5.5, "#ff6a9c", t, 3.5, 12)


def portal(colour, out):
    def draw(t):
        ring = oval(0, 0, 23, 38, 40)
        fill(ring, "#0d0d1f", t)
        line(ring + ring[:3], t, 13)
        line(ring + ring[:3], t, 6, colour)
        line(arc(0, 0, 9, 0.3, 4.2, 14, ry=17), t, 2.6, colour + "aa")
        # an arrow: into the blue one, out of the orange one
        d = 1 if out else -1
        line([(-d * 9, 0), (d * 7, 0)], t, 7)
        blob(clockwise(dens([(d * 4, -8), (d * 13, 0), (d * 4, 8)], 3)), colour, t, 3.5)
        line([(-d * 9, 0), (d * 5, 0)], t, 3.5, colour)
    return draw


HOOPS = {"paint-0": COLOURS[0], "paint-1": COLOURS[1], "paint-2": COLOURS[2], "paint-3": COLOURS[3], "paint-4": COLOURS[4],
         "paint-5": COLOURS[5],
         "pump": "#5fd98a", "star": "#fff27a", "gilding": "#ffd447", "fuse": "#d9503f", "spark": "#fff27a",
         "heart": "#ff6a9c", "twin": "#3fc4ee", "clock": "#ffab3d", "magnet": "#d9503f", "ghost": "#e8f8ff", "rainbow": None}


def hoop(colour, front):
    """A ring standing upright across the breeze: the far half goes behind the bubbles, the near half in front."""
    def draw(t):
        rx, ry = 18, 60
        a0 = math.pi / 2 if front else -math.pi / 2
        pts = arc(0, 0, rx, a0, a0 + math.pi, 24, ry=ry)
        line(pts, t, 16 if front else 14)
        if colour is None:
            for k in range(6):
                line(pts[k * 4:k * 4 + 5], t, 9 if front else 7, RAINBOW[k] if front else shade(RAINBOW[k], 0.72))
        else:
            line(pts, t, 9 if front else 7, colour if front else shade(colour, 0.72))
        if front:
            for k in range(2, 23, 5):  # candy stripes
                line(pts[k:k + 2], t, 9, "#fffdf2")
            for sy in (-1, 1):
                disc(0, sy * ry, 8, "#fffdf2" if colour is None else colour, t, 4, 12)
    return draw


def pip(on):
    return lambda t: disc(0, 0, 4.5, "#fff27a" if on else "#3a3560", t, 3, 10)


def horn(t):
    blob(clockwise(spline([(-30, -40), (0, -16), (34, -11), (34, 11), (0, 16), (-30, 40)], True, 6)), "#e8c65a", t, 5)
    blob(oval(-30, 0, 11, 40, 26), "#7a5a1e", t, 5)
    line([(4, -12), (26, -9)], t, 2.6, "#fff3a8")


def mini(x, y, r, t, colour="#fffdf2"):
    """A little soap bubble: a ring and a glint."""
    line(oval(x, y, r, r, max(10, int(r * 1.6))) + oval(x, y, r, r, max(10, int(r * 1.6)))[:2], t, max(1.6, r * 0.22), colour)
    if r >= 5:
        line([(x - r * 0.45, y - r * 0.35), (x - r * 0.2, y - r * 0.55)], t, max(1.4, r * 0.2), "#ffffff")


def nozzle(t):
    """A bubble wand's ring on a brass collar: plainly where the bubbles come out."""
    blob(clockwise(dens([(-9, 20), (-13, 6), (13, 6), (9, 20)], 4)), "#e8c65a", t, 4.5)
    ring = oval(0, -8, 15, 13, 26)
    fill(ring, "#bfe9ffaa", t)
    line(ring + ring[:2], t, 9)
    line(ring + ring[:2], t, 4.5, "#fffdf2")
    line([(-7, -13), (-2, -16)], t, 2.4, "#ffffff")


def pipe(t):
    line([(-34, 0), (34, 0)], t, 22)
    line([(-36, 0), (36, 0)], t, 13, "#c9a646")
    line([(-36, -3), (36, -3)], t, 3, "#e8c65a")


def joint(t):
    disc(0, 0, 11, "#c9a646", t, 4.5, 14)
    disc(0, 0, 3.5, "#7a5a1e", t, 2, 8)


SECTION = ["#d9503f", "#3f9bb0", "#8a6cc9", "#4fae7a", "#3a3f8f"]
SECTION_D = ["#a8382c", "#2c7486", "#654a9e", "#368259", "#272a66"]
SECTION_W = [400, 260, 260, 220, 170]
SECTION_H = 150  # 38 above the body for chimneys and aerials, then a body 112 tall


def plate(x, y, w, h, o, colour="#f4ead0"):
    """A sign bolted to the machine: what this part does, as a picture."""
    blob(rrect(x, y, w, h, 9), colour, o, 4.5)


def section(i):
    """
    One bolted-on part of the machine.  Each shows its job in the line that makes bubbles:
    air, soap, wands, a pressure dome, and something stranger.
    """
    w = SECTION_W[i]

    def draw(t):
        o = t.at(-w / 2, -SECTION_H / 2)  # top left of the sprite
        if i == 2:  # chimneys behind the body, puffing bubbles
            for x in (w * 0.2, w * 0.8):
                blob(rrect(x - 9, 14, 18, 34, 4), SECTION_D[i], o, 4.5)
                blob(rrect(x - 14, 9, 28, 9, 4), "#fffdf2", o, 4.5)
            mini(w * 0.2 + 16, 6, 5, o)
            mini(w * 0.8 - 17, 5, 6, o)
        if i == 4:  # an aerial with a spark
            line([(w / 2, 40), (w / 2, 16)], o, 7)
            line([(w / 2, 40), (w / 2, 16)], o, 3, "#c9d2e3")
            blob(star_pts(w / 2, 12, 11), "#ffe45c", o, 3.5)
        body = rrect(5, 40, w - 10, 106, 14)
        fill(body, SECTION[i], o)
        fill(rrect(8, 98, w - 16, 46, 12), SECTION_D[i], o)
        ink(body, o, 5.5, closed=True)
        for x, y in ((17, 52), (w - 17, 52), (17, 134), (w - 17, 134)):
            disc(x, y, 3, shade(SECTION[i], 1.5), o, 2.2, 10)

        if i == 0:
            # AIR: a caged fan blowing three gusts along the body into a gauge
            cx, cy = 74, 93
            disc(cx, cy, 40, "#2a2440", o, 5)
            for k in range(3):
                a = k * 2.094 + 0.4
                tip = (cx + math.cos(a) * 31, cy + math.sin(a) * 31)
                side = (cx + math.cos(a + 1.0) * 20, cy + math.sin(a + 1.0) * 20)
                blob(clockwise(spline([(cx, cy), side, tip, (cx + math.cos(a - 0.25) * 16, cy + math.sin(a - 0.25) * 16)], True, 5)),
                     "#f4ead0", o, 3.5)
            disc(cx, cy, 8, "#d9503f", o, 3.5, 12)
            for r in (40, 27):  # the cage
                ring = oval(cx, cy, r, r, 30)
                line(ring + ring[:2], o, 2.2, "#c9d2e3")
            for k, (y, x1) in enumerate(((70, 262), (93, 282), (116, 262))):
                gust = spline([(128, y), (160, y - 7), (196, y + 7), (232, y - 4), (x1, y)], False, 8)
                line(gust, o, 8)
                line(gust, o, 4, "#fffdf2")
                head = [(x1 - 10, y - 10), (x1 + 6, y), (x1 - 10, y + 10)]
                line(head, o, 8)
                line(head, o, 4, "#fffdf2")
            gx = w - 62
            disc(gx, 93, 30, "#fffdf2", o, 5)
            for k in range(5):
                a = math.pi * (1.1 + 0.2 * k)
                line([(gx + math.cos(a) * 20, 93 + math.sin(a) * 20), (gx + math.cos(a) * 25, 93 + math.sin(a) * 25)], o, 2.4)
            line([(gx, 93), (gx + 14, 76)], o, 3.5, "#d9503f")
            disc(gx, 93, 4.5, INK, o, 2, 10)
        elif i == 1:
            # SOAP: a glass tank of soapy water with foam on top, and a sign with a drop
            tank = rrect(20, 52, 124, 84, 14)
            blob(tank, "#d6f3ff", o, 5)
            fill(rrect(24, 84, 116, 48, 10), "#5fbfe6", o)
            for bx, by, br in ((40, 82, 8), (56, 78, 10), (76, 82, 8), (94, 77, 11), (114, 82, 8), (128, 80, 6)):
                disc(bx, by, br, "#fffdf2", o, 2.6, 14)
            for bx, by, br in ((46, 112, 5), (70, 104, 4), (92, 118, 6), (120, 108, 4.5)):
                mini(bx, by, br, o)
            ink(tank, o, 5, closed=True)
            line([(30, 62), (30, 96)], o, 3, "#ffffff")
            plate(162, 58, 78, 72, o)
            drop = clockwise(spline([(201, 68), (216, 96), (212, 112), (201, 118), (190, 112), (186, 96)], True, 6))
            blob(drop, "#3fc4ee", o, 4)
            line([(195, 100), (197, 108)], o, 2.6, "#ffffff")
            mini(226, 72, 5, o, "#3fc4ee")
            mini(174, 116, 4, o, "#3fc4ee")
        elif i == 2:
            # WANDS: a wheel of bubble rings dipping through a trough of soap, bubbles coming off the top
            cx, cy = w / 2, 90
            fill(rrect(40, 116, w - 80, 24, 10), "#5fbfe6", o)
            ink(rrect(40, 116, w - 80, 24, 10), o, 4.5, closed=True)
            for k in range(6):
                a = k * math.pi / 3 + 0.26
                ex, ey = cx + math.cos(a) * 30, cy + math.sin(a) * 30
                line([(cx, cy), (ex, ey)], o, 6)
                line([(cx, cy), (ex, ey)], o, 2.6, "#f4ead0")
                rx, ry = cx + math.cos(a) * 42, cy + math.sin(a) * 42
                ring = oval(rx, ry, 11, 11, 16)
                fill(ring, "#bfe9ffcc", o)
                line(ring + ring[:2], o, 6.5)
                line(ring + ring[:2], o, 3, "#fffdf2")
            disc(cx, cy, 11, "#ffe45c", o, 4, 14)
            for bx, by, br in ((cx - 72, 66, 7), (cx - 92, 86, 5), (cx + 74, 62, 8), (cx + 94, 84, 5)):
                mini(bx, by, br, o)
        elif i == 3:
            # PRESSURE: hazard stripes, and a round window on one huge bubble being blown up
            for k in range(7):
                x = 22 + k * 26
                blob(dens([(x, 48), (x + 13, 48), (x + 5, 60), (x - 8, 60)], 3), "#ffe45c", o, 3)
            cx, cy = w / 2, 100
            disc(cx, cy, 38, "#16213f", o, 6)
            big = oval(cx, cy, 27, 27, 30)
            fill(big, "#a877f255", o)
            for k, c in enumerate(("#ff6a9c", "#ffe45c", "#3fc4ee")):
                arc_pts = arc(cx, cy, 27 - k * 3.2, math.pi * (0.75 + k * 0.05), math.pi * (1.75 - k * 0.05), 14)
                line(arc_pts, o, 2.6, c)
            line(big + big[:2], o, 2.6, "#fffdf2")
            line([(cx - 14, cy - 12), (cx - 7, cy - 18)], o, 3.4, "#ffffff")
            for a in (0.5, 2.1, 3.7, 5.3):  # window bolts
                disc(cx + math.cos(a) * 38, cy + math.sin(a) * 38, 3.4, "#c9d2e3", o, 2.2, 10)
        else:
            # STRANGE: an atom whose electrons are bubbles
            cx, cy = w / 2, 94
            disc(cx, cy, 44, "#1b1740", o, 5)
            for k, c in enumerate(("#ff6a9c", "#ffe45c", "#3fc4ee")):
                orbit = oval(0, 0, 38, 13, 34)
                line(orbit + orbit[:2], o.at(cx, cy, rot=k * 60), 3, c)
            disc(cx, cy, 11, "#c9b8ff", o, 4, 14)
            line([(cx - 5, cy - 4), (cx - 2, cy - 7)], o, 2.2, "#ffffff")
            for a, r in ((0.3, 36), (2.5, 34), (4.4, 35)):
                mini(cx + math.cos(a) * r, cy + math.sin(a) * r * 0.75, 5.5, o)
    return draw


# ------------------------------------------------------------------ the buttons

BUTTON = {"paper": "#f4ead0", "pink": "#ff6a9c", "red": "#d9503f", "green": "#5fd98a", "yellow": "#ffe45c", "tab": "#3d4580"}
STATES = ["normal", "hover", "pressed", "disabled"]
BUTTON_W, BUTTON_H = 200, 72


def grey(hex_colour):
    """Most of the way to slate: a button that cannot be pressed."""
    r, g, b = (int(hex_colour[k:k + 2], 16) for k in (1, 3, 5))
    return "#%02x%02x%02x" % tuple(int(v * 0.3 + c * 0.7) for v, c in zip((r, g, b), (112, 118, 150)))


def button(colour, state):
    """
    A pill drawn like the bubbles: ink outline, a shine top left, a darker belly, and a hard shadow it sits above.
    The ends (45 units each side) keep their shape; the game stretches the middle to fit the words.
      normal    raised on its shadow
      hover     brighter, a longer shine
      pressed   pushed down onto its shadow, darker, the shine all but gone
      disabled  greyed, flat, no shine
    """
    def draw(t):
        o = t.at(-BUTTON_W / 2, -BUTTON_H / 2)
        base = BUTTON[colour]
        down = 5 if state == "pressed" else 0
        if state == "hover":
            base = shade(base, 1.22)
        elif state == "pressed":
            base = shade(base, 0.88)
        elif state == "disabled":
            base = grey(base)
        edge = "#4a4c6e" if state == "disabled" else INK
        if state in ("normal", "hover"):
            fill(rrect(4, 12, 192, 56, 28), INK, o)
            ink(rrect(4, 12, 192, 56, 28), o, 4, closed=True)
        pill = rrect(4, 4 + down, 192, 56, 28)
        fill(pill, base, o)
        if state != "disabled":
            fill(rrect(10, 36 + down, 180, 20, 10), shade(base, 0.9), o)
        ink(pill, o, 5, edge, closed=True)
        if state == "normal":
            line([(22, 20), (34, 15)], o, 5.5, "#ffffff")
            line([(41, 14), (42, 13.6)], o, 3.6, "#ffffff")
        elif state == "hover":
            line([(21, 21), (38, 14)], o, 6.5, "#ffffff")
            line([(45.5, 12.6), (46.5, 12.2)], o, 4.4, "#ffffff")
        elif state == "pressed":
            line([(24, 23 + down), (30, 20 + down)], o, 3.5, "#ffffffaa")
    return draw


def switch(on):
    """A bubble sliding in a tube: left and asleep when off, right and awake when on."""
    def draw(t):
        o = t.at(-62, -34)
        tube = rrect(4, 6, 116, 56, 28)
        blob(tube, "#ff6a9c" if on else "#1b1f40", o, 5)
        if on:
            fill(rrect(10, 36, 104, 20, 10), shade("#ff6a9c", 0.9), o)
            ink(tube, o, 5, closed=True)
        x = 92 if on else 32
        knob = oval(x, 34, 21, 21, 28)
        fill(knob, "#fffdf2" if on else "#8d93b8", o)
        ink(knob + knob[:2], o, 4, closed=False, taper=False)
        line([(x - 11, 26), (x - 5, 21)], o, 4, "#ffffff")
        if on:  # eyes open and a smile
            disc(x - 6, 36, 2.6, INK, o, 1.5, 8)
            disc(x + 7, 36, 2.6, INK, o, 1.5, 8)
            line(arc(x + 0.5, 40, 6, 0.25 * math.pi, 0.75 * math.pi, 8), o, 2.4)
        else:   # eyes shut
            line([(x - 9, 37), (x - 3, 37)], o, 2.4)
            line([(x + 4, 37), (x + 10, 37)], o, 2.4)
    return draw


# ------------------------------------------------------------------ the sun's slot machine
# The cabinet, its lever and what is printed on the reels.  The game slides the reel tiles behind the window.

def glyph(pts, t, colour, size=11.0):
    line(pts, t, size)
    line(pts, t, size * 0.5, colour)


TWO = [(-11, -11), (-3, -19), (8, -15), (8, -5), (-11, 16), (12, 16)]
THREE = [(-10, -15), (0, -20), (9, -13), (1, -2), (10, 7), (2, 18), (-10, 13)]
ONE = [(-6, -12), (2, -19), (2, 17)]


def digit(pts, t, colour, size=11.0):
    glyph(pts if pts is ONE else spline(pts, False, 8), t, colour, size)


def times(t, colour):
    glyph([(-7, -7), (7, 7)], t, colour, 8)
    glyph([(7, -7), (-7, 7)], t, colour, 8)


def reel(kind):
    def draw(t):
        blob(rrect(-46, -46, 92, 92, 12), "#fffdf2", t, 4)
        fill(rrect(-41, 26, 82, 15, 7), "#f1e7c9", t)
        if kind == "double":
            times(t.at(-22, 6), "#ffab3d")
            digit(TWO, t.at(12, 0, 1.5), "#ffab3d")
        elif kind == "triple":
            times(t.at(-22, 6), "#ff6a9c")
            digit(THREE, t.at(12, 0, 1.5), "#ff6a9c")
        elif kind == "half":
            times(t.at(-28, 8, 0.8), "#5fd98a")
            digit(ONE, t.at(-8, 0, 1.4), "#5fd98a")
            digit(ONE, t.at(16, -16, 0.6), "#5fd98a", 9)
            glyph([(30, -22), (12, 20)], t, "#5fd98a", 7)
            digit(TWO, t.at(30, 14, 0.6), "#5fd98a", 9)
        elif kind == "star":
            fill(star_pts(0, 2, 38), INK, t)
            fill(star_pts(0, 2, 31), "#ffd447", t)
            fill(oval(-8, -8, 6, 3.4, 10), "#fffdf2dd", t.at(0, 0, rot=-35))
        elif kind == "nap":
            zzz(t.at(0, 4, 1.7))
        else:  # the sun wins
            o = t.at(0, 0, 0.72)
            sky_sun_mad(o)
            sun_face("snarl")(o)
    return draw


def slots_body(t):
    fill(oval(0, 166, 190, 12, 30), "#00000033", t)
    # marquee, with bulbs
    blob(rrect(-150, -172, 300, 80, 26), "#ffd447", t, 6)
    fill(rrect(-140, -128, 280, 22, 10), "#ffb83d", t)
    for i in range(9):
        disc(-128 + i * 32, -160, 5.5, "#fffdf2" if i % 2 == 0 else "#ff6a9c", t, 2.6, 10)
    # the cabinet
    blob(rrect(-196, -110, 392, 272, 28), "#d9503f", t, 6)
    fill(rrect(-188, 96, 376, 58, 22), "#b93c33", t)
    fill(oval(-150, -96, 30, 6, 16), "#fffdf2aa", t)
    fill(oval(-108, -98, 6, 4, 10), "#fffdf2aa", t)
    # the window
    blob(rrect(-174, -88, 348, 136, 18), "#ffd447", t, 5)
    blob(rrect(-162, -76, 324, 112, 12), "#2a2440", t, 4)
    # where the result is written
    blob(rrect(-150, 60, 300, 40, 10), "#1b1f40", t, 4)
    # the tray the winnings fall into
    blob(rrect(-104, 112, 208, 34, 12), "#c9d2e3", t, 4)
    fill(rrect(-92, 120, 184, 18, 7), "#1b1f40", t)
    # where the lever is bolted on
    blob(rrect(190, 8, 26, 44, 8), "#c9d2e3", t, 4)


def slots_lever(t):
    line([(0, 78), (0, -52)], t, 13)
    line([(0, 78), (0, -52)], t, 6.5, "#c9d2e3")
    disc(0, -62, 17, "#ff6a9c", t, 5, 20)
    fill(oval(-6, -69, 5, 3, 10), "#fffdf2dd", t.at(0, 0, rot=-35))


def fly_star(t):
    fill(star_pts(0, 0, 21), INK, t)
    fill(star_pts(0, 0, 16), "#ffd447", t)


def sun_sulk(t):
    """Beaten at its own machine."""
    for sx in (-1, 1):
        fill(oval(sx * 15, -6, 6, 7, 18), INK, t)
        blob([(sx * 6, -15), (sx * 25, -15), (sx * 25, -8), (sx * 6, -8)], "#ffc93d", t, 3)
        fill(oval(sx * 15 + 3, -2, 1.6, 2, 8), "#fffdf2", t)
    line(quad((-15, 22), (0, 10), (15, 22), 12), t, 4)
    line([(-9, 27), (9, 27)], t, 2.6)


def ui_things():
    out = [(f"btn-{c}-{s}", BUTTON_W, BUTTON_H, 2, button(c, s)) for c in BUTTON for s in STATES]
    out += [("switch-off", 124, 68, 2, switch(False)), ("switch-on", 124, 68, 2, switch(True))]
    out += [("slots-body", 464, 372, 2, slots_body), ("slots-lever", 44, 176, 2, slots_lever)]
    out += [(f"reel-{k}", 100, 100, 2, reel(k)) for k in ("double", "lose", "half", "triple", "nap", "star")]
    out += [("fly-coin", 48, 48, 2, coin("#ffd447")), ("fly-star", 48, 48, 2, fly_star)]
    return out


# ------------------------------------------------------------------ the silly gadgets
# Each has the cross-eyed look of something that should not be here.

def face_eyes(shut):
    """The one face everything wears, first drawn on the cactus: two tall ink eyes.  Shut, they are two short lines."""
    def draw(t):
        for sx in (-1, 1):
            if shut:
                line([(sx * 6 - 3, 0.5), (sx * 6, 1.6), (sx * 6 + 3, 0.5)], t, 2.2)
            else:
                fill(oval(sx * 6, 0, 2.6, 4, 14), INK, t)
    return draw


def face_mouth(t):
    line([(-6, 1), (0, -1), (6, 1)], t, 2.6)


def duck(t):
    blob(spline([(-28, 6), (-22, -6), (-4, -2), (16, -4), (30, -14), (28, 10), (14, 26), (-12, 26)], True, 8), "#ffd447", t, 5)
    disc(-8, -14, 17, "#ffd447", t, 5)
    blob(spline([(-24, -14), (-38, -10), (-36, -4), (-22, -6)], True, 6), "#ff8a2e", t, 3.5)
    line(arc(10, 8, 12, 0.3, 2.2, 8), t, 2.6, "#d9a51c")
    fill(oval(-14, -26, 5, 2.6, 10), "#fffdf2bb", t.at(0, 0, rot=-30))


def trampoline(t):
    for x in (-28, 28):
        line([(x * 0.8, -6), (x, 18)], t, 5)
        line([(x * 0.8, -6), (x, 18)], t, 2.4, "#c9cee0")
    for k in range(5):
        x = -24 + k * 12
        line([(x, -6), (x + 3, 2), (x - 3, 6)], t, 1.8, "#8d93a8")
    blob(oval(0, -9, 36, 8, 30), "#3fc4ee", t, 4.5)
    fill(oval(0, -9, 26, 4.5, 24), "#1d6f8f", t)
    fill(oval(-14, -12, 9, 1.8, 10), "#fffdf2aa", t)


def banana(t):
    for rot, flip in ((-70, 1), (0, 1), (70, 1)):
        b = t.at(0, 4, rot=rot)
        blob(spline([(-5, 0), (-10, 16), (-6, 30), (2, 34), (8, 24), (6, 0)], True, 7), "#ffe45c", b, 4)
        fill(spline([(-2, 4), (-4, 18), (0, 28), (3, 18), (2, 4)], True, 6), "#fff6c2", b)
    blob(rrect(-6, -16, 12, 20, 5), "#ffd447", t, 4)
    blob(rrect(-3.5, -22, 7, 7, 2), "#6b4a2e", t, 3)


def cat(t):
    for sx in (-1, 1):
        blob([(sx * 26, -8), (sx * 30, -34), (sx * 8, -24)], "#f29a3e", t, 4.5)
        fill([(sx * 23, -14), (sx * 26, -27), (sx * 14, -22)], "#ffb9c4", t)
    blob(oval(0, 0, 30, 26, 34, wobble=0.015), "#f29a3e", t, 5)
    for x in (-10, 0, 10):
        line([(x, -24), (x * 0.9, -15)], t, 2.6, "#c9702a")
    for sx in (-1, 1):
        for dy in (-3, 3):
            line([(sx * 14, 12 + dy * 0.4), (sx * 34, 10 + dy * 2)], t, 1.6)
    # one paw up, ready
    blob(oval(27, 20, 9, 7, 14), "#fffdf2", t, 3.5)


def toaster(t):
    for x in (-10, 10):
        blob(rrect(x - 8, -32, 16, 24, 5), "#e8b56a", t, 3.5)
        line(rrect(x - 4.5, -28, 9, 16, 3), t, 1.8, "#b9824a")
    blob(rrect(-30, -16, 60, 44, 10), "#c9d2e3", t, 5)
    fill(rrect(-25, -12, 20, 5, 2), "#fffdf2cc", t)
    line([(-20, -16), (20, -16)], t, 3.5)
    blob(rrect(31, -6, 7, 12, 3), "#d9503f", t, 3)
    for x in (-20, 20):
        blob(rrect(x - 5, 27, 10, 6, 2), "#3a3f58", t, 3)


def dryer(t):
    """Points along +x, like the fan's arrow."""
    blob(rrect(-18, 8, 16, 30, 6), "#c93f6f", t, 4.5)
    blob(spline([(-30, -12), (-22, -22), (10, -20), (30, -14), (34, 0), (30, 14), (10, 20), (-22, 22), (-30, 12)], True, 8),
         "#ff6a9c", t, 5)
    blob(oval(33, 0, 5, 14, 18), "#3a3f58", t, 4)
    for y in (-7, 0, 7):
        line([(31, y), (35, y)], t, 1.8, "#c9d2e3")
    fill(oval(-16, -15, 8, 2.6, 10), "#fffdf2aa", t.at(0, 0, rot=-8))


def cushion(t):
    blob(spline([(20, -10), (36, -16), (40, -8), (26, 0)], True, 6), "#d9503f", t, 4)
    blob(oval(-4, 4, 30, 24, 34, wobble=0.03), "#ff6a9c", t, 5)
    line(oval(-4, 4, 21, 16, 26), t, 2.2, "#c93f6f")
    fill(oval(-18, -12, 8, 3, 10), "#fffdf2aa", t.at(0, 0, rot=-25))


def pig(t):
    for x in (-16, 16):
        blob(rrect(x - 6, 18, 12, 12, 4), "#ff8fb0", t, 4)
    for sx in (-1, 1):
        blob([(sx * 12, -20), (sx * 26, -30), (sx * 24, -12)], "#ff8fb0", t, 4)
    blob(oval(0, 2, 32, 25, 34, wobble=0.015), "#ffa9c2", t, 5)
    blob(rrect(-9, -24, 18, 5, 2), "#7a2438", t, 2.6)
    blob(oval(-2, 9, 11, 8, 18), "#ff7fa3", t, 3.5)
    for x in (-6, 2):
        fill(oval(x, 9, 2, 3, 8), "#7a2438", t)
    line(spline([(30, 0), (38, -4), (36, 4), (40, 6)], False, 6), t, 2.6, "#ff7fa3")


def disco(t):
    line([(0, -38), (0, -24)], t, 2.6)
    disc(0, 2, 27, "#c9d2e3", t, 5)
    for k in range(-2, 3):
        line(arc(0, 2, 25, -math.pi / 2, math.pi / 2, 12, ry=25), t.at(0, 0), 0.1)
        line([(k * 10 * 0.95, 2 - math.sqrt(max(0, 25 ** 2 - (k * 10) ** 2))), (k * 10 * 0.95, 2 + math.sqrt(max(0, 25 ** 2 - (k * 10) ** 2)))],
             t, 1.6, "#8d93a8")
        y = 2 + k * 10
        w = math.sqrt(max(0, 25 ** 2 - (k * 10) ** 2))
        line([(-w, y), (w, y)], t, 1.6, "#8d93a8")
    for x, y, c in ((-12, -8, "#ff6a9c"), (8, -12, "#3fc4ee"), (-4, 8, "#ffe45c"), (14, 6, "#5fd98a"), (-14, 14, "#a877f2")):
        fill(rrect(x - 4, y - 4, 8, 8, 1.5), c, t)
    # a clear patch for its face
    fill(oval(0, 3, 15, 12, 20), "#e6ebf5", t)


def gnome(t):
    blob(rrect(-15, 12, 30, 22, 8), "#3f7fd9", t, 4.5)
    blob(spline([(-19, -2), (-17, 16), (-8, 28), (0, 31), (8, 28), (17, 16), (19, -2)], True, 7), "#fffdf2", t, 4.5)
    blob(oval(0, -6, 17, 12, 22), "#f6c9a4", t, 4)
    blob(spline([(-21, -8), (-10, -24), (2, -40), (10, -24), (21, -8), (0, -12)], True, 7), "#d9503f", t, 5)
    blob(oval(0, 1, 6, 5, 12), "#f29a8a", t, 2.6)


# ------------------------------------------------------------------ out to get you

def slot(t):
    blob(rrect(-28, -30, 56, 62, 9), "#d9503f", t, 5)
    blob(rrect(-22, -22, 44, 20, 5), "#fffdf2", t, 3.5)
    for x in (-8, 6):
        line([(x, -21), (x, -3)], t, 2)
    for x, c in ((-15, "#ffd447"), (-1, "#ff6a9c"), (13, "#ffd447")):
        fill(star_pts(x, -12, 5.5), c, t)
    blob(rrect(-14, 20, 28, 8, 3), "#3a3f58", t, 3)
    # the lever
    line([(28, 4), (38, 4), (38, -18)], t, 5)
    line([(28, 4), (38, 4), (38, -18)], t, 2.2, "#c9d2e3")
    disc(38, -22, 6, "#ffd447", t, 3.5, 12)
    fill(oval(-18, -27, 8, 2.2, 10), "#fffdf2aa", t)


def dice(t):
    blob(rrect(-24, -24, 48, 48, 10), "#fffdf2", t, 5)
    fill(rrect(-24, 14, 48, 10, 5), "#d8d2c0", t)
    for x, y in ((-15, -16), (15, -16), (-15, 16), (15, 16)):
        disc(x, y, 3.4, "#d9503f", t, 1.5, 10)


def umbrella(t):
    line([(0, -8), (0, 28), (6, 34), (11, 29)], t, 5)
    line([(0, -8), (0, 28), (6, 34), (11, 29)], t, 2.2, "#b9824a")
    top = [(-36, -4)] + arc(0, -4, 36, math.pi, 2 * math.pi, 24, ry=30)[1:-1] + [(36, -4)]
    scallop = [(36 - k * 4, -4 + (5 if k % 6 == 3 else 0) * 1.0) for k in range(19)]
    canopy = top + [(24, 2), (12, -4), (0, 2), (-12, -4), (-24, 2)]
    blob(canopy, "#5fd98a", t, 5)
    for x in (-12, 12):
        line([(x, -4), (x * 0.5, -32)], t, 2.2, "#3b8f52")
    disc(0, -35, 3.5, "#ffd447", t, 3, 10)


def scarecrow(t):
    line([(0, -6), (0, 36)], t, 6)
    line([(0, -6), (0, 36)], t, 2.6, "#b9824a")
    line([(-30, 6), (30, 6)], t, 6)
    line([(-30, 6), (30, 6)], t, 2.6, "#b9824a")
    blob([(-18, 0), (18, 0), (22, 24), (-22, 24)], "#3f7fd9", t, 4.5)
    for sx in (-1, 1):
        for k in range(3):
            line([(sx * 30, 6), (sx * (36 + k), -2 + k * 7)], t, 2, "#e8b56a")
    disc(0, -14, 14, "#e8b56a", t, 4.5)
    blob([(-20, -22), (20, -22), (12, -26), (6, -40), (-6, -40), (-12, -26)], "#7a4f28", t, 4)
    line([(-4, 16), (4, 16)], t, 2, "#2c5fa8")


def crow(t):
    """Flying to the right, beak open."""
    blob(spline([(-22, 0), (-10, -12), (10, -12), (22, -4), (14, 8), (-8, 10)], True, 8), "#2a2440", t, 4.5)
    blob([(-4, -8), (-18, -32), (10, -12)], "#3a3358", t, 4)
    blob([(-20, 2), (-36, -4), (-34, 8)], "#2a2440", t, 3.5)
    blob([(20, -6), (36, -8), (22, 0)], "#ffab3d", t, 3)
    blob([(20, -1), (34, 3), (20, 3)], "#ffab3d", t, 3)
    fill(oval(13, -6, 3.4, 3.4, 10), "#fffdf2", t)
    fill(oval(14, -6, 1.6, 1.6, 8), INK, t)


def face_brows(t):
    """What the sun wears when it has had enough of you."""
    line([(-11, -3), (-2, 2)], t, 2.6)
    line([(11, -3), (2, 2)], t, 2.6)


def zzz(t):
    for x, y, k in ((-10, 8, 0.7), (0, -2, 1.0), (12, -14, 1.3)):
        z = [(x - 5 * k, y - 5 * k), (x + 5 * k, y - 5 * k), (x - 5 * k, y + 5 * k), (x + 5 * k, y + 5 * k)]
        line(z, t, 6)
        line(z, t, 2.6, "#fffdf2")


# ------------------------------------------------------------------ the backdrop
# A bright day over green hills.  Outlines here are softer than the ink, so the scenery sits behind the bubbles.

def lumps(circles, flat=None):
    """Circles melted into one outline; flat cuts everything below that line off."""
    g = Point(circles[0][0], circles[0][1]).buffer(circles[0][2], 24)
    for x, y, r in circles[1:]:
        g = g.union(Point(x, y).buffer(r, 24))
    if flat is not None:
        g = g.intersection(sh_box(-2000, -2000, 2000, flat))
    return list(g.exterior.coords)[:-1]


SUN_LINE = "#c7741c"


def sky_rays(t):
    """The sun's rays, on their own so they can turn behind its face."""
    fill(oval(0, 0, 100, 100, 50), "#fff6b022", t)
    for i in range(12):
        a = i * math.pi / 6
        long = 88 if i % 2 == 0 else 74
        tip = (long * math.cos(a), long * math.sin(a))
        l, r = a - 0.15, a + 0.15
        pts = [(54 * math.cos(l), 54 * math.sin(l)), tip, (54 * math.cos(r), 54 * math.sin(r))]
        blob(pts, "#ffd447" if i % 2 == 0 else "#ffb83d", t, 4, SUN_LINE)


def sky_sun(t):
    blob(oval(0, 0, 50, 50, 44, wobble=0.012), "#ffe45c", t, 5, SUN_LINE)
    fill(oval(-16, -20, 20, 12, 20), "#fff9c9aa", t.at(0, 0, rot=-30))
    # cheeks; its eyes and mouth are the shared face, laid on by the game so it can blink
    for x in (-30, 30):
        fill(oval(x, 10, 7, 4.5, 14), "#ff8a6caa", t)


# The sun is the villain of the piece, so it gets a face of its own: all sugar while it is calm, all teeth when it is not.
SUN_MAD_LINE = "#8f2f14"


def sun_face(kind):
    def grin_top(x):
        return 12 - 11 * (x / 33) ** 2

    def grin_low(x):
        return 34 - 33 * (x / 33) ** 2

    def sweet_mouth(t):
        line(quad((-21, 9), (0, 30), (21, 9), 14), t, 4)
        for sx in (-1, 1):
            line([(sx * 25, 6), (sx * 20, 11)], t, 3)

    def grin(t, open_wide):
        drop = 10 if open_wide else 0
        xs = [-33 + 66 * i / 22 for i in range(23)]
        lips = [(x, grin_top(x)) for x in xs] + [(x, grin_low(x) + drop * (1 - (x / 33) ** 2)) for x in reversed(xs)]
        blob(lips, "#5a1420", t, 4)
        if open_wide:
            fill(oval(0, 34, 13, 7, 16), "#ff6a7c", t)
        for i in range(-3, 4):
            x = i * 9
            fill([(x - 4.5, grin_top(x - 4.5)), (x + 4.5, grin_top(x + 4.5)), (x, grin_top(x) + 10)], "#fffdf2", t)
        for i in range(-3, 3):
            x = i * 9 + 4.5
            low = lambda v: grin_low(v) + drop * (1 - (v / 33) ** 2)
            fill([(x - 4.5, low(x - 4.5)), (x + 4.5, low(x + 4.5)), (x, low(x) - 9)], "#fffdf2", t)
        ink(lips, t, 3, INK, closed=True)

    def draw(t):
        if kind in ("sweet", "shut"):
            for sx in (-1, 1):
                if kind == "shut":
                    line(quad((sx * 15 - 8, -6), (sx * 15, -17), (sx * 15 + 8, -6), 10), t, 3.6)
                else:
                    fill(oval(sx * 15, -9, 6.5, 12, 22), INK, t)
                    fill([(sx * 15, -9), (sx * 15 + 8, -15), (sx * 15 + 8, -5)], "#ffe45c", t)  # the pie cut
                    fill(oval(sx * 15 - 2, -15, 1.8, 3, 10), "#fffdf2", t)
                line(quad((sx * 8, -27), (sx * 16, -32), (sx * 24, -26), 8), t, 2.6)
            sweet_mouth(t)
        elif kind == "smirk":
            for sx in (-1, 1):
                fill(oval(sx * 15, -7, 6.5, 9, 20), INK, t)
                # heavy lids
                blob([(sx * 5, -13), (sx * 26, -20), (sx * 27, -12), (sx * 6, -7)], "#ffc93d", t, 3)
                fill(oval(sx * 15 - 2, -4, 1.6, 2.2, 8), "#fffdf2", t)
            line([(-20, 14), (-6, 18), (10, 16), (23, 6)], t, 4)
            line([(20, 2), (26, 7)], t, 3)
        else:
            for sx in (-1, 1):
                blob([(sx * 6, -6), (sx * 27, -19), (sx * 29, -6), (sx * 17, 1), (sx * 7, -1)], "#fff3a8", t, 3)
                fill(oval(sx * 13, -5, 3, 3.6, 10), INK, t)
                blob([(sx * 2, -9), (sx * 28, -29), (sx * 32, -22), (sx * 5, -1)], "#5a1420", t, 3)
            grin(t, kind == "laugh")
    return draw


def sky_rays_mad(t):
    """Flames instead of rays."""
    for i in range(16):
        a = i * math.pi / 8
        long = 112 if i % 2 == 0 else 86
        bend = 0.16 if i % 2 == 0 else -0.12
        tip = (long * math.cos(a + bend), long * math.sin(a + bend))
        l, r = a - 0.2, a + 0.2
        mid = ((long * 0.7) * math.cos(a - 0.1), (long * 0.7) * math.sin(a - 0.1))
        pts = [(52 * math.cos(l), 52 * math.sin(l)), mid, tip, (52 * math.cos(r), 52 * math.sin(r))]
        blob(pts, "#ff7a2e" if i % 2 == 0 else "#ffb83d", t, 4, SUN_MAD_LINE)


def sky_sun_mad(t):
    blob(oval(0, 0, 50, 50, 44, wobble=0.012), "#ff9a3d", t, 5, SUN_MAD_LINE)
    fill(oval(0, 22, 44, 26, 30), "#f0642e55", t)
    fill(oval(-16, -22, 18, 9, 20), "#ffd98aaa", t.at(0, 0, rot=-30))


def sky_cloud(kind):
    shapes = [[(-70, 16, 26), (-34, 0, 34), (8, -8, 40), (50, 6, 30), (80, 20, 20)],
              [(-52, 10, 24), (-18, -6, 32), (26, 0, 30), (58, 14, 20)]]

    def draw(t):
        pts = lumps(shapes[kind], 32)
        fill(pts, "#ffffff", t)
        # the shaded underside: the same shape, slid down and cut to the cloud
        g = Polygon(pts)
        under = g.intersection(sh_translate(g, 0, 20)).intersection(sh_box(-2000, 12, 2000, 2000))
        for ring in ([under] if under.geom_type == "Polygon" else list(under.geoms)):
            if ring.geom_type == "Polygon" and not ring.is_empty:
                fill(list(ring.exterior.coords)[:-1], "#d3e8fb", t)
        ink(pts, t, 4.5, "#5b86bd", closed=True)
        for x, y, r in shapes[kind][1:3]:
            line(arc(x, y, r - 9, math.pi * 1.1, math.pi * 1.5, 7), t, 3.2, "#bcd9f5")
    return draw


def sky_hill(body, stripe, edge):
    def draw(t):
        top = [(-250 + 500 * i / 40, 70 - 132 * math.sin(math.pi * i / 40) ** 0.8) for i in range(41)]
        fill(top + [(250, 74), (-250, 74)], body, t)
        line(top, t, 5, edge)
        for k in (0.34, 0.6):  # the lie of the land
            ridge = [(x * (1 - k * 0.5) + 30 * k, y + (70 - y) * k) for x, y in top[6:35]]
            line(ridge, t, 3, stripe)
    return draw


def sky_suds(t):
    circles = [(-118, 20, 24), (-84, 6, 30), (-40, 12, 26), (0, -2, 34), (44, 10, 28), (84, 4, 26), (120, 20, 22)]
    pts = lumps(circles, 30)
    blob(pts, "#f4fbff", t, 4.5, "#5b86bd")
    for x, y, r in circles[1::2]:
        line(arc(x, y, r - 8, math.pi * 1.1, math.pi * 1.55, 7), t, 3, "#bcd9f5")
    for x, y, r in ((-62, 16, 6), (22, 14, 7), (66, 18, 5), (-12, 20, 4)):
        line(oval(x, y, r, r, 14), t, 2.2, "#8fb8e6")


def sky_gust(t):
    """A puff of wind: two streaks, the upper one curling over at its end."""
    curl = [(-120, 0), (-60, -4), (0, -2), (50, -6), (78, -18), (72, -34), (54, -34), (48, -22), (58, -14)]
    ink(spline(curl, closed=False, per=10), t, 6, "#ffffff")
    ink(spline([(-90, 22), (-30, 18), (40, 22), (96, 16)], closed=False, per=10), t, 5, "#ffffff")


def sky_tuft(t):
    """Grass, drawn around its root so it can lean."""
    for x, tip, h, c in ((-9, -17, 26, "#3f9a4e"), (8, 16, 24, "#3f9a4e"), (0, 2, 38, "#56b85c")):
        blob([(x - 5, 0), (x + (tip - x) * 0.5 - 4, -h * 0.55), (tip, -h), (x + (tip - x) * 0.5 + 4, -h * 0.5), (x + 5, 0)], c, t, 3, "#236b3c")


def sky_flower(petal):
    def draw(t):
        ink(spline([(0, 0), (2, -20), (0, -40)], closed=False, per=8), t, 4.5, "#236b3c", taper=False, flat=True)
        blob([(0, -14), (12, -24), (16, -16)], "#56b85c", t, 2.5, "#236b3c")
        for i in range(6):
            a = i * math.pi / 3 + 0.3
            blob(oval(11 * math.cos(a), -46 + 11 * math.sin(a), 7.5, 7.5, 12), petal, t, 2.6, "#7a4a6b")
        blob(oval(0, -46, 6.5, 6.5, 12), "#ffd447", t, 2.6, "#7a4a6b")
    return draw


def things():
    """(name, width, height, pixels per unit, draw) for every sprite outside the bubble atlas."""
    out = [("coin-0", 50, 50, 2, coin("#d99a5b")), ("coin-1", 50, 50, 2, coin("#e6e2d3")), ("coin-2", 50, 50, 2, coin("#ffd447"))]
    out += [("medal-0", 60, 60, 2, medal("#ffd447", "#ff6a9c")), ("medal-1", 60, 60, 2, medal("#c9d2e3", "#5fd98a")),
            ("medal-2", 60, 60, 2, medal("#7fe6ff", "#ffe45c"))]
    for level in range(5):
        out += [(f"spike-{level}-0", 40, 48, 2, spike(level, 0)), (f"spike-{level}-1", 40, 48, 2, spike(level, 1)),
                (f"wall-{level}", 38, 126, 2, wall(level))]
    out += [("fan-body", 76, 76, 2, fan_body), ("face-eyes", 22, 12, 6, face_eyes(False)), ("face-shut", 22, 12, 6, face_eyes(True)), ("face-mouth", 18, 8, 6, face_mouth),
            ("slot", 96, 74, 2, slot), ("dice", 60, 60, 2, dice), ("umbrella", 84, 84, 2, umbrella), ("scarecrow", 84, 88, 2, scarecrow),
            ("crow", 84, 76, 2, crow), ("face-brows", 28, 10, 6, face_brows), ("zzz", 44, 44, 2, zzz),
            ("zone-umbrella", 270, 270, 1, zone(130, "#5fd98a12", "#3b8f5299")),
            ("duck", 84, 70, 2, duck), ("trampoline", 80, 44, 2, trampoline), ("banana", 80, 80, 2, banana),
            ("cat", 80, 76, 2, cat), ("toaster", 84, 76, 2, toaster), ("dryer", 84, 84, 2, dryer), ("cushion", 92, 68, 2, cushion),
            ("pig", 88, 72, 2, pig), ("disco", 64, 84, 2, disco), ("gnome", 52, 84, 2, gnome),
            ("zone-disco", 250, 250, 1, zone(120, "#ff6a9c18", "#a877f299")), ("zone-gnome", 270, 270, 1, zone(130, "#5fd98a14", "#3b8f5299")),
            ("dumb-stand", 76, 136, 2, dumb_stand), ("dumb-blades", 84, 84, 2, dumb_blades), ("dumb-hub", 44, 52, 2, dumb_hub), ("fan-blades", 60, 60, 2, fan_blades), ("fan-arrow", 30, 36, 2, fan_arrow),
            ("bumper", 80, 80, 2, bumper(False)), ("bumper-lit", 80, 80, 2, bumper(True)), ("plank", 184, 30, 2, plank),
            ("zone-vortex", 340, 340, 1, zone(165, "#8a6cc91c", "#a877f288")), ("vortex-swirl", 320, 320, 1, vortex_swirl),
            ("vortex-core", 38, 38, 2, vortex_core),
            ("zone-lamp", 290, 290, 1, zone(140, "#ffe45c22", "#ffe45c99")), ("lamp-sun", 84, 84, 2, lamp_sun),
            ("zone-freezer", 290, 290, 1, zone(140, "#bfe9ff22", "#bfe9ffaa")), ("flake", 70, 70, 2, flake),
            ("cactus", 80, 86, 2, cactus), ("portal-in", 66, 96, 2, portal("#3fc4ee", False)),
            ("portal-out", 66, 96, 2, portal("#ffab3d", True)), ("pip-on", 18, 18, 2, pip(True)), ("pip-off", 18, 18, 2, pip(False)),
            ("horn", 88, 96, 2, horn), ("nozzle", 58, 52, 2, nozzle), ("pipe", 84, 28, 2, pipe), ("joint", 30, 30, 2, joint)]
    out += [("sky-rays", 210, 210, 2, sky_rays), ("sky-sun", 116, 116, 2, sky_sun),
            ("sky-rays-mad", 250, 250, 2, sky_rays_mad), ("sky-sun-mad", 116, 116, 2, sky_sun_mad),
            ("sun-sweet", 84, 84, 2, sun_face("sweet")), ("sun-shut", 84, 84, 2, sun_face("shut")),
            ("sun-smirk", 84, 84, 2, sun_face("smirk")), ("sun-snarl", 84, 84, 2, sun_face("snarl")),
            ("sun-laugh", 84, 96, 2, sun_face("laugh")), ("sun-sulk", 84, 84, 2, sun_sulk),
            ("sky-cloud-0", 220, 110, 2, sky_cloud(0)), ("sky-cloud-1", 170, 90, 2, sky_cloud(1)),
            ("sky-hill-0", 510, 150, 1, sky_hill("#9bdc8c", "#84cd7c", "#5aa868")),
            ("sky-hill-1", 510, 150, 1, sky_hill("#6cc56f", "#58b463", "#3b8f52")), ("sky-suds", 300, 76, 2, sky_suds),
            ("sky-gust", 260, 84, 2, sky_gust), ("sky-tuft", 50, 84, 2, sky_tuft),
            ("sky-flower-0", 50, 124, 2, sky_flower("#ffffff")), ("sky-flower-1", 50, 124, 2, sky_flower("#ff9ec0"))]
    for key, colour in HOOPS.items():
        out += [(f"hoop-{key}-back", 60, 146, 2, hoop(colour, False)), (f"hoop-{key}-front", 60, 146, 2, hoop(colour, True))]
    for i in range(5):
        out.append((f"section-{i + 1}", SECTION_W[i], SECTION_H, 2, section(i)))
    return out


SHEET_W = 2048


def pack(items):
    """Shelves, tallest first.  Returns where each sprite sits, in pixels, and the sheet's height."""
    order = sorted(items, key=lambda s: -s[2] * s[3])
    x = y = shelf = 0
    place = {}
    for name, w, h, u, _ in order:
        pw, ph = int(w * u) + 12, int(h * u) + 12
        if x + pw > SHEET_W:
            x, y, shelf = 0, y + shelf, 0
        place[name] = {"x": x + 6, "y": y + 6, "w": pw - 12, "h": ph - 12, "u": u}
        x += pw
        shelf = max(shelf, ph)
    return place, y + shelf


def main():
    what = sys.argv[1]
    emit({"op": "add", "layer": {"id": "art", "kind": "paint", "name": "art", "cels": [{"id": "art0", "frame": 0}]}})
    if what == "bubbles":
        for row, power in enumerate(POWERS):
            for colour in range(len(COLOURS) + 1):
                for m, mood in enumerate(("calm", "scared")):
                    t = T((colour * 2 + m + 0.5) * CELL, (row + 0.5) * CELL, 1.0)
                    power_bubble(R, colour, power, mood, t)
    elif what in ("size", "uisize"):
        place, height = pack(things() if what == "size" else ui_things())
        print(f"{SHEET_W} {height}")
        return
    else:
        items = things() if what == "things" else ui_things()
        place, height = pack(items)
        for name, w, h, u, draw in items:
            p = place[name]
            draw(T(p["x"] + p["w"] / 2, p["y"] + p["h"] / 2, float(u)))
        with open(sys.argv[2], "w") as f:
            json.dump({"cell": CELL, "r": R, "powers": POWERS, "width": SHEET_W, "height": height, "sprites": place}, f, indent=1)
            f.write("\n")
    print("\n".join(OUT))


main()
