# SPDX-License-Identifier: GPL-3.0-or-later
"""Draws the Inter typeface (SIL Open Font License 1.1) as small bitmaps for the remote's screen, into src/fonts.js.

Needs Pillow and Inter's .otf files: python3 tools/bake-fonts.py /path/to/inter
"""
import base64
import json
import pathlib
import sys

from PIL import Image, ImageDraw, ImageFont

LETTERS = [chr(c) for c in range(32, 127)] + list("éèüöñ£€°λ")
SETS = {
    "title": ("InterDisplay-SemiBold.otf", 12),
    "name": ("Inter-SemiBold.otf", 10),
    "room": ("Inter-Regular.otf", 9),
    "label": ("Inter-Medium.otf", 9),
    "clock": ("Inter-Medium.otf", 8),
    "splash": ("InterDisplay-Medium.otf", 15),
}
HEAD = """// SPDX-License-Identifier: OFL-1.1
// The Inter typeface, Copyright (c) 2016 The Inter Project Authors, drawn as small bitmaps by tools/bake-fonts.py.
"""

fonts = {}
for place, (file, size) in SETS.items():
    font = ImageFont.truetype(str(pathlib.Path(sys.argv[1]) / file), size)
    ascent, descent = font.getmetrics()
    height = ascent + descent
    glyphs = {}
    for letter in LETTERS:
        width = max(1, round(font.getlength(letter)), font.getbbox(letter)[2])
        image = Image.new("L", (width, height), 0)
        ImageDraw.Draw(image).text((0, 0), letter, font=font, fill=255)
        glyphs[letter] = [width, base64.b64encode(image.tobytes()).decode()]
    fonts[place] = {"h": height, "asc": ascent, "g": glyphs}

body = json.dumps(fonts, ensure_ascii=False, separators=(",", ":"))
out = pathlib.Path(__file__).parent.parent / "src" / "fonts.js"
out.write_text(f"{HEAD}export const FONTS={body};\n", encoding="utf-8")
