#!/usr/bin/env bash
# Rebuilds the style test drawing from its generator and renders a preview.
# Needs the klad command line (https://github.com/klad-app/klad) on the path.
set -euo pipefail
cd "$(dirname "$0")"
rm -rf style-test.klad
klad new style-test.klad --width 1800 --height 1300 --background '#0f1226' >/dev/null
python3 style_test.py | klad apply style-test.klad >/dev/null 2>&1
klad export style-test.klad --background -o style-test.png

# The llama's poses as sprites for the game.
for pose in idle blow; do
  rm -rf "llama-$pose.klad"
  klad new "llama-$pose.klad" --width 1040 --height 1240 >/dev/null
  python3 style_test.py "llama-$pose" 2>"llama-$pose.meta.json" | klad apply "llama-$pose.klad" >/dev/null 2>&1
  klad export "llama-$pose.klad" -o "../public/sprites/llama-$pose.png"
done

# Everything else the game draws: the bubble atlas, and one sheet of coins, spikes, gadgets, hoops and machine parts.
# sprites.py needs shapely (pip install shapely).
rm -rf bubbles.klad things.klad
klad new bubbles.klad --width 3696 --height 2640 >/dev/null
python3 sprites.py bubbles | klad apply bubbles.klad >/dev/null 2>&1
klad export bubbles.klad -o ../public/sprites/bubbles.png
read -r tw th < <(python3 sprites.py size)
klad new things.klad --width "$tw" --height "$th" >/dev/null
python3 sprites.py things ../src/rendering/sprites.json | klad apply things.klad >/dev/null 2>&1
klad export things.klad -o ../public/sprites/things.png

# Small cuts for the menu page and the page icon (needs Pillow).
python3 menu.py ../public/sprites/bubbles.png ../public

# The buttons and switches, in every state, on a sheet of their own; cut.py slices it into one picture each.
rm -rf ui.klad
read -r uw uh < <(python3 sprites.py uisize)
klad new ui.klad --width "$uw" --height "$uh" >/dev/null
python3 sprites.py ui ui.meta.json | klad apply ui.klad >/dev/null 2>&1
klad export ui.klad -o ui.png
python3 cut.py ui.png ui.meta.json ../public/ui
