#!/usr/bin/env python3
"""Popfinity style test sheet and the llama's poses.  The drawing helpers live in kit.py.

Prints klad ops as JSON lines.  Build with art/build.sh.
"""
import json
import math

from kit import *  # noqa: F401,F403
from kit import OUT, T, blob, blower, bubble, emit, hoop, ink, oval, rng, shade, spline, star_pts, COLOURS, RAINBOW, INK, CREAM, W, H, crown, drop, pump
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
