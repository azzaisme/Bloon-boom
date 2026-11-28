#!/usr/bin/env bash
# Rebuilds the style test drawing from its generator and renders a preview.
# Needs the klad command line (https://github.com/klad-app/klad) on the path.
set -euo pipefail
cd "$(dirname "$0")"
rm -rf style-test.klad
klad new style-test.klad --width 1800 --height 1100 --background '#0f1226' >/dev/null
python3 style_test.py | klad apply style-test.klad >/dev/null 2>&1
klad export style-test.klad --background -o style-test.png
