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
