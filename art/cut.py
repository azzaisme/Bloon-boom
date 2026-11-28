"""Slices the sheet of buttons and switches into one picture per sprite, for CSS to use.

    python3 cut.py ui.png ui.meta.json ../public/ui
"""
import json
import os
import sys

from PIL import Image


def main(sheet_path: str, meta_path: str, out: str) -> None:
    sheet = Image.open(sheet_path).convert("RGBA")
    os.makedirs(out, exist_ok=True)
    for name, p in json.load(open(meta_path))["sprites"].items():
        sheet.crop((p["x"], p["y"], p["x"] + p["w"], p["y"] + p["h"])).save(f"{out}/{name}.png", optimize=True)


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2], sys.argv[3])
