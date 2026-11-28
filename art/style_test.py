#!/usr/bin/env python3
"""Style test sheet: cartoon bubbles, specials, a pop burst and the bubble blower.

Prints klad ops as JSON lines.  Build with art/build.sh.

Purpose: decide the look.  Focus: the character blowing a bubble (centre left).
Light: one soft key light from the top left, so highlights sit top left and
the darker rim sits bottom right on everything.
"""
import json
import math

W, H = 1800, 1100
INK = "#191530"
OUT = []


def emit(op):
    OUT.append(json.dumps(op))


def layer(lid, name):
    emit({"op": "add", "layer": {"id": lid, "kind": "vector", "name": name}})


def node(lid, n):
    emit({"op": "add", "node": n, "in": lid, "frame": 0})


def line(w=7.0, paint=INK):
    return {"paint": paint, "width": w, "cap": "round", "join": "round"}


def ell(cx, cy, rx, ry, fill="none", stroke=None, **kw):
    n = {"type": "ellipse", "cx": cx, "cy": cy, "rx": rx, "ry": ry, "fill": fill}
    if stroke:
        n["stroke"] = stroke
    n.update(kw)
    return n


def path(d, fill="none", stroke=None, **kw):
    n = {"type": "path", "d": d, "fill": fill}
    if stroke:
        n["stroke"] = stroke
    n.update(kw)
    return n


def group(children, x=0.0, y=0.0, scale=1.0, rotate=0.0, **kw):
    n = {"type": "group", "children": children,
         "transform": {"x": x, "y": y, "sx": scale, "sy": scale, "rotate": rotate, "pivot": [0, 0]}}
    n.update(kw)
    return n


def circle_d(r, cx=0.0, cy=0.0):
    return (f"M{cx - r} {cy} A{r} {r} 0 1 0 {cx + r} {cy} "
            f"A{r} {r} 0 1 0 {cx - r} {cy} Z")


def shade(hex_colour, k):
    """k < 1 darkens towards a cool navy, k > 1 lightens towards white."""
    r, g, b = (int(hex_colour[i:i + 2], 16) for i in (1, 3, 5))
    if k <= 1:
        tr, tg, tb = 30, 24, 70
        t = 1 - k
    else:
        tr, tg, tb = 255, 255, 255
        t = k - 1
    r, g, b = (round(c + (tc - c) * t) for c, tc in ((r, tr), (g, tg), (b, tb)))
    return f"#{r:02x}{g:02x}{b:02x}"


COLOURS = {
    "cyan": "#33c6f4",
    "mint": "#46dd8b",
    "purple": "#a56cf6",
    "amber": "#ffa52e",
    "rose": "#ff5c9d",
}
RAINBOW = ["#ff5c9d", "#ffa52e", "#ffe14d", "#46dd8b", "#33c6f4", "#a56cf6"]


def bubble_parts(r, colour, rainbow=False):
    """A bubble drawn around 0,0 with radius r."""
    lw = max(4.0, r * 0.105)
    parts = []
    if rainbow:
        bands = []
        n = len(RAINBOW)
        bw = 2.2 * r / n
        ca, sa = math.cos(math.radians(28)), math.sin(math.radians(28))
        for i, c in enumerate(RAINBOW):
            xa = -1.1 * r + i * bw - (0.6 * r if i == 0 else 0)
            xb = -1.1 * r + (i + 1) * bw + (0.6 * r if i == n - 1 else 1)
            pts = [(xa, -1.6 * r), (xb, -1.6 * r), (xb, 1.6 * r), (xa, 1.6 * r)]
            d = "M" + " L".join(f"{x * ca - y * sa:.1f} {x * sa + y * ca:.1f}" for x, y in pts) + " Z"
            bands.append(path(d, fill=c + "e0"))
        parts.append(group(bands, clip=circle_d(r)))
    else:
        parts.append(ell(0, 0, r, r, fill=shade(colour, 1.08) + "d8"))
        # the darker crescent away from the light
        parts.append(path(
            f"M{0.92 * r} {-0.38 * r} A{r} {r} 0 0 1 {-0.38 * r} {0.92 * r} "
            f"A{1.22 * r} {1.22 * r} 0 0 0 {0.92 * r} {-0.38 * r} Z",
            fill=shade(colour, 0.72) + "b0"))
        # a pale inner ring, the film's edge
        parts.append(ell(0, 0, r * 0.86, r * 0.86, stroke=line(lw * 0.5, shade(colour, 1.5) + "90")))
    # the chunky highlight, top left
    parts.append(path(
        f"M{-0.66 * r} {-0.18 * r} C{-0.70 * r} {-0.52 * r} {-0.46 * r} {-0.72 * r} {-0.16 * r} {-0.70 * r} "
        f"C{-0.06 * r} {-0.69 * r} {-0.06 * r} {-0.56 * r} {-0.17 * r} {-0.54 * r} "
        f"C{-0.36 * r} {-0.51 * r} {-0.48 * r} {-0.38 * r} {-0.50 * r} {-0.18 * r} "
        f"C{-0.51 * r} {-0.07 * r} {-0.65 * r} {-0.07 * r} {-0.66 * r} {-0.18 * r} Z",
        fill="#ffffffe6"))
    parts.append(ell(0.50 * r, 0.52 * r, 0.085 * r, 0.085 * r, fill="#ffffffb0"))
    # outline, coloured dark so each bubble keeps its hue at the edge
    edge = INK if rainbow else shade(colour, 0.34)
    parts.append(ell(0, 0, r, r, stroke=line(lw, edge)))
    return parts


def bolt(s):
    return path(f"M{0.18 * s} {-0.62 * s} L{-0.34 * s} {0.08 * s} L{-0.02 * s} {0.08 * s} "
                f"L{-0.2 * s} {0.62 * s} L{0.36 * s} {-0.14 * s} L{0.04 * s} {-0.14 * s} Z",
                fill="#fff27a", stroke=line(max(3.0, s * 0.12)))


def star(s, fill="#ffffff"):
    pts = []
    for i in range(10):
        a = -math.pi / 2 + i * math.pi / 5
        rr = s * (0.62 if i % 2 == 0 else 0.27)
        pts.append(f"{rr * math.cos(a):.1f} {rr * math.sin(a):.1f}")
    return path("M" + " L".join(pts) + " Z", fill=fill, stroke=line(max(3.0, s * 0.12)))


def bomb(s):
    return group([
        path(f"M{0.16 * s} {-0.34 * s} Q{0.3 * s} {-0.66 * s} {0.52 * s} {-0.52 * s}", stroke=line(max(3.0, s * 0.12))),
        ell(0.56 * s, -0.5 * s, 0.11 * s, 0.11 * s, fill="#ffd23e", stroke=line(max(2.5, s * 0.08))),
        ell(-0.04 * s, 0.1 * s, 0.44 * s, 0.44 * s, fill="#2b2745", stroke=line(max(3.0, s * 0.12))),
        path(f"M{-0.3 * s} {0.02 * s} Q{-0.28 * s} {-0.2 * s} {-0.1 * s} {-0.2 * s}",
             stroke=line(max(3.0, s * 0.1), "#ffffffcc")),
    ])


def coin(s):
    return group([
        ell(0, 0, 0.5 * s, 0.5 * s, fill="#ffd23e", stroke=line(max(3.0, s * 0.12))),
        ell(0, 0, 0.32 * s, 0.32 * s, stroke=line(max(2.5, s * 0.09), "#c98a12")),
        path(f"M{-0.3 * s} {-0.12 * s} Q{-0.22 * s} {-0.32 * s} {-0.04 * s} {-0.36 * s}",
             stroke=line(max(2.5, s * 0.09), "#fff6c4")),
    ])


def label(lid, text, x, y, size=30, fill="#aab2d8"):
    node(lid, {"type": "text", "text": text, "font": "Baloo 2 Bold" if False else "Bangers", "size": size,
               "x": x, "y": y, "align": "center", "tracking": 2, "fill": fill})


# ---------------------------------------------------------------- character

SKIN = "#f3b88c"
SKIN_D = "#d98f66"
HAIR = "#4b2e2b"
SHIRT = "#fff0cf"
OVER = "#3f83a8"
OVER_D = "#2c6384"
BOOT = "#e9583f"
LW = 7.0


def limb(d, colour, width):
    """A limb as a fat line: a dark one under a coloured one gives an even outline."""
    return [path(d, stroke=line(width + 2 * LW)), path(d, stroke=line(width, colour))]


def wand(hx, hy, cx, cy, ry, tilt):
    """Stick from the hand to a ring whose centre is cx,cy."""
    parts = [path(f"M{hx} {hy} L{cx} {cy + ry * 0.9}", stroke=line(9 + 2 * 5)),
             path(f"M{hx} {hy} L{cx} {cy + ry * 0.9}", stroke=line(9, "#ff7a59"))]
    ring = [ell(0, 0, ry * 0.55, ry, fill="#bfeaff55", stroke=line(15)),
            ell(0, 0, ry * 0.55, ry, stroke=line(7, "#ffd23e")),
            path(f"M{-ry * 0.2} {-ry * 0.5} Q{-ry * 0.3} {-ry * 0.1} {-ry * 0.18} {ry * 0.2}",
                 stroke=line(5, "#ffffffd0"))]
    parts.append(group(ring, x=cx, y=cy, rotate=tilt))
    return parts


def character(pose):
    """Drawn around the feet at 0,0, facing right, about 400 px tall."""
    blow = pose == "blow"
    p = []
    lean = 4 if blow else 0

    # ground shadow
    p.append(ell(6, 2, 120, 16, fill="#00000055"))

    # legs and boots (back to front)
    for x in (-34, 32):
        p.append(path(f"M{x - 22} -96 L{x - 22} -22 L{x + 22} -22 L{x + 22} -96 Z", fill=OVER_D if x < 0 else OVER,
                      stroke=line(LW)))
        p.append(path(f"M{x - 26} -30 L{x - 26} -6 Q{x - 26} 0 {x - 18} 0 L{x + 40} 0 Q{x + 50} 0 {x + 48} -12 "
                      f"Q{x + 44} -30 {x + 22} -32 Z", fill=BOOT, stroke=line(LW)))
        p.append(path(f"M{x - 20} -9 L{x + 44} -9", stroke=line(5, "#b8402c")))

    # body: shirt, then the overalls over it
    body = "M-58 -214 Q-70 -150 -66 -84 Q-64 -72 -50 -72 L52 -72 Q66 -72 68 -84 Q72 -150 58 -214 Q0 -232 -58 -214 Z"
    p.append(path(body, fill=SHIRT, stroke=line(LW)))
    bib = "M-66 -100 Q-67 -130 -64 -150 L-50 -150 L-50 -182 L50 -182 L50 -150 L66 -150 Q69 -130 68 -100 Q68 -72 52 -72 L-50 -72 Q-66 -72 -66 -100 Z"
    p.append(path(bib, fill=OVER, stroke=line(LW)))
    p.append(path("M-66 -100 Q-67 -125 -65 -146 L-48 -146 Q-52 -110 -46 -76 L-50 -76 Q-66 -76 -66 -100 Z", fill=OVER_D))
    for sx in (-38, 38):
        p.append(path(f"M{sx} -180 L{sx * 1.2} -216", stroke=line(16 + 2 * LW)))
        p.append(path(f"M{sx} -180 L{sx * 1.2} -216", stroke=line(16, OVER)))
        p.append(ell(sx, -168, 7, 7, fill="#ffd23e", stroke=line(4)))
    p.append(path("M-18 -140 L18 -140 L16 -112 Q0 -104 -16 -112 Z", fill=OVER_D, stroke=line(5)))

    # head
    hx, hy = 10 + lean, -305
    head = [ell(-66, 14, 22, 26, fill=SKIN, stroke=line(LW)),
            path("M-70 8 Q-60 14 -64 26", stroke=line(4, SKIN_D)),
            ell(0, 0, 104, 96, fill=SKIN, stroke=line(LW))]
    # cheek shadow away from the light
    head.append(path("M88 40 A104 96 0 0 1 -30 92 A130 120 0 0 0 88 40 Z", fill=SKIN_D + "90"))
    # hair: a cap with a swoop and a tuft
    hair = ("M-104 -6 Q-112 -80 -50 -104 Q-20 -128 6 -108 Q20 -140 52 -122 Q44 -110 50 -100 "
            "Q104 -80 102 -22 Q84 -58 44 -62 Q10 -40 -40 -52 Q-72 -44 -84 -8 Q-92 12 -104 -6 Z")
    head.append(path(hair, fill=HAIR, stroke=line(LW)))
    head.append(path("M-70 -66 Q-40 -96 0 -92", stroke=line(6, "#7a4c44")))
    # goggles pushed up on the forehead
    head.append(path("M-92 -52 Q0 -86 98 -46", stroke=line(12 + 2 * 5)))
    head.append(path("M-92 -52 Q0 -86 98 -46", stroke=line(12, "#5a4a7a")))
    for gx, gy in ((14, -66), (66, -58)):
        head.append(ell(gx, gy, 25, 21, fill="#bfeaff", stroke=line(LW)))
        head.append(ell(gx, gy, 25, 21, stroke=line(3, "#ffd23e"), transform={"sx": 0.78, "sy": 0.78, "pivot": [gx, gy]}))
        head.append(path(f"M{gx - 12} {gy - 4} Q{gx - 8} {gy - 12} {gx + 2} {gy - 12}", stroke=line(4, "#ffffff")))
    # face
    if blow:
        for ex in (30, 78):
            head.append(path(f"M{ex - 15} 2 Q{ex} -16 {ex + 15} 2", stroke=line(LW)))
        head.append(ell(62, 42, 34, 26, fill="#ff8f8f70"))
        head.append(path("M40 30 Q66 12 92 34", stroke=line(4, SKIN_D)))
        head.append(ell(101, 44, 9, 13, fill="#7a2e3a", stroke=line(6)))
    else:
        for ex in (30, 78):
            head.append(ell(ex, -2, 13, 19, fill=INK))
            head.append(ell(ex + 4, -9, 5, 6, fill="#ffffff"))
        head.append(ell(8, 30, 17, 11, fill="#ff8f8f70"))
        head.append(ell(90, 30, 11, 9, fill="#ff8f8f70"))
        head.append(path("M34 34 Q56 62 82 34 Z", fill="#7a2e3a", stroke=line(LW)))
        head.append(path("M44 50 Q57 58 71 50 Q57 44 44 50 Z", fill="#ff8f8f"))
    p.append(group(head, x=hx, y=hy, rotate=6 if blow else 0))

    # near arm with the wand
    if blow:
        p += wand(132, -248, 178, -262, 34, 6)
        p += limb("M34 -196 Q70 -160 96 -190 Q118 -214 130 -244", SHIRT, 26)
        p.append(ell(132, -248, 19, 19, fill=SKIN, stroke=line(LW)))
        # breath
        for dy, ln in ((-18, 22), (0, 30), (18, 22)):
            p.append(path(f"M{124} {-261 + dy} L{124 + ln * 0.5} {-262 + dy * 1.25}", stroke=line(5, "#ffffff90")))
    else:
        p += wand(104, -150, 150, -226, 34, 24)
        p += limb("M34 -196 Q52 -150 76 -146 Q92 -144 102 -150", SHIRT, 26)
        p.append(ell(104, -150, 19, 19, fill=SKIN, stroke=line(LW)))
    return p


# ---------------------------------------------------------------- the sheet

layer("bg", "background")
node("bg", {"type": "rect", "x": 0, "y": 0, "w": W, "h": H,
            "fill": {"linear": {"from": [0, 0], "to": [0, H], "stops": [[0, "#1b2140"], [1, "#0f1226"]]}}})
node("bg", ell(W * 0.58, H * 0.42, 760, 520,
               fill={"radial": {"center": [W * 0.58, H * 0.42], "radius": 760,
                                "stops": [[0, "#2c3566"], [1, "#2c356600"]]}}))
# floor the character stands on
node("bg", path(f"M0 {H - 150} Q{W / 2} {H - 180} {W} {H - 150} L{W} {H} L0 {H} Z", fill="#141831"))

layer("bubbles", "bubbles")
x0 = 880
for i, (name, c) in enumerate(COLOURS.items()):
    cx = x0 + i * 160
    node("bubbles", group(bubble_parts(64, c), x=cx, y=160, name=name))
node("bubbles", group(bubble_parts(64, None, rainbow=True), x=x0 + 5 * 160, y=160, name="rainbow"))

# specials: a coloured bubble with a small icon
specials = [("gold", "cyan", coin), ("bomb", "rose", bomb), ("lightning", "purple", bolt), ("bonus", "mint", star)]
for i, (name, cname, icon) in enumerate(specials):
    cx = x0 + 80 + i * 160
    kids = bubble_parts(56, COLOURS[cname])
    kids.insert(len(kids) - 3, group([icon(52)], x=6, y=8))
    node("bubbles", group(kids, x=cx, y=390, name=name))

# sizes: pressure makes them bigger or smaller
for i, r in enumerate((100, 62, 40, 26)):
    cx = (960, 1150, 1275, 1360)[i]
    node("bubbles", group(bubble_parts(r, COLOURS["amber" if i % 2 == 0 else "cyan"]), x=cx, y=700 + (100 - r) * 0.5))

# a pop burst
burst = []
c = COLOURS["rose"]
for k in range(8):
    a = k * math.pi / 4 + 0.2
    r1, r2 = 44, 78 + (10 if k % 2 else 0)
    burst.append(path(f"M{r1 * math.cos(a):.1f} {r1 * math.sin(a):.1f} L{r2 * math.cos(a):.1f} {r2 * math.sin(a):.1f}",
                      stroke=line(12, shade(c, 0.34))))
    burst.append(path(f"M{r1 * math.cos(a):.1f} {r1 * math.sin(a):.1f} L{r2 * math.cos(a):.1f} {r2 * math.sin(a):.1f}",
                      stroke=line(6, shade(c, 1.25))))
    a2 = a + math.pi / 8
    burst.append(ell(102 * math.cos(a2), 102 * math.sin(a2), 8 if k % 2 else 12, 8 if k % 2 else 12,
                     fill=c, stroke=line(4, shade(c, 0.34))))
burst.append(ell(0, 0, 118, 118, stroke=line(5, c + "90")))
node("bubbles", group(burst, x=1640, y=410, name="pop"))

layer("people", "blower")
node("people", group(character("idle"), x=160, y=H - 120, scale=1.12, name="idle"))
node("people", group(character("blow"), x=520, y=H - 120, scale=1.12, name="blow"))
# the bubble growing on the wand
node("people", group(bubble_parts(46, COLOURS["cyan"]), x=520 + 1.12 * 232, y=H - 120 - 1.12 * 262))

layer("labels", "labels")
label("labels", "COLOURS + RAINBOW", x0 + 2.5 * 160, 268)
label("labels", "GOLD      BOMB      LIGHTNING      BONUS", x0 + 80 + 1.5 * 160, 506)
label("labels", "POP", 1640, 550)
label("labels", "PRESSURE SIZES", 1160, 830)
label("labels", "IDLE", 175, H - 80)
label("labels", "BLOW", 535, H - 80)

print("\n".join(OUT))
