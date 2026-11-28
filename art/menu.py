"""Small cuts from the bubble sheet for the pages around the game: the menu's floating bubbles and the page icon.

    python3 menu.py ../public/sprites/bubbles.png ../public
"""
import sys

from PIL import Image

CELL = 264   # one cell of the bubble sheet (see sprites.py)
OUT = 160    # one cell of the menu strip
COLOURS = 7  # clear, blue, green, purple, orange, pink, rainbow


def main(sheet_path: str, public: str) -> None:
    sheet = Image.open(sheet_path).convert("RGBA")
    strip = Image.new("RGBA", (OUT * COLOURS, OUT), (0, 0, 0, 0))
    for c in range(COLOURS):
        # the calm face of each colour sits in every second column of the top row
        cell = sheet.crop((c * 2 * CELL, 0, c * 2 * CELL + CELL, CELL))
        strip.paste(cell.resize((OUT, OUT), Image.LANCZOS), (c * OUT, 0))
    strip.save(f"{public}/sprites/menu-bubbles.png", optimize=True)
    # the icon: one blue bubble, cropped close
    icon = sheet.crop((2 * CELL, 0, 3 * CELL, CELL)).crop((52, 52, CELL - 52, CELL - 52))
    icon.resize((192, 192), Image.LANCZOS).save(f"{public}/icon.png", optimize=True)


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
