"""Rasterize the Jal water drop into Microsoft Store tile sizes."""

import subprocess
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1]
SVG = ROOT / "assets" / "brand" / "drop.svg"
OUT = ROOT / "desktop" / "build" / "appx"
FONT = ROOT / "web" / "src" / "fonts" / "Nunito.ttf"
BG = (5, 9, 20, 255)


def render_drop(size):
    dest = OUT / "_drop.png"
    subprocess.check_call([
        "rsvg-convert", "-w", str(size), "-h", str(size),
        "-o", str(dest), str(SVG),
    ])
    image = Image.open(dest).convert("RGBA")
    dest.unlink()
    return image


def fit(base, sprite, box):
    x, y, width, height = box
    scale = min(width / sprite.width, height / sprite.height)
    resized = sprite.resize(
        (max(1, int(sprite.width * scale)), max(1, int(sprite.height * scale))),
        Image.Resampling.LANCZOS,
    )
    base.alpha_composite(resized, (
        x + (width - resized.width) // 2,
        y + (height - resized.height) // 2,
    ))


def save(image, name):
    image.convert("RGB").save(OUT / name, "PNG")


def word(draw, text, size, x, y, color):
    font = ImageFont.truetype(str(FONT), size)
    box = font.getbbox(text)
    width = box[2] - box[0]
    draw.text((x, y - box[1]), text, font=font, fill=color)
    return width, box[3] - box[1]


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    drop = render_drop(512)
    squares = {
        "StoreLogo.png": 50,
        "Square44x44Logo.png": 44,
        "Square150x150Logo.png": 150,
    }
    for name, size in squares.items():
        tile = Image.new("RGBA", (size, size), BG)
        pad = max(2, size // 10)
        fit(tile, drop, (pad, pad, size - 2 * pad, size - 2 * pad))
        save(tile, name)

    tile = Image.new("RGBA", (300, 300), BG)
    fit(tile, drop, (40, 24, 220, 200))
    draw = ImageDraw.Draw(tile)
    font = ImageFont.truetype(str(FONT), 54)
    box = font.getbbox("jal")
    width = box[2] - box[0]
    word(draw, "jal", 54, (300 - width) // 2, 236, (231, 246, 255, 255))
    save(tile, "StoreTile300x300.png")

    wide = Image.new("RGBA", (310, 150), BG)
    fit(wide, drop, (18, 16, 118, 118))
    word(ImageDraw.Draw(wide), "jal", 64, 156, 40, (231, 246, 255, 255))
    save(wide, "Wide310x150Logo.png")


if __name__ == "__main__":
    main()
