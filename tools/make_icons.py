"""Генерация PNG-иконок приложения ИАС «ГЛАС» (python3 tools/make_icons.py)."""
import os
from PIL import Image, ImageDraw, ImageFont

CANDIDATES = [
    "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
    "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf",
]

def font(size):
    for p in CANDIDATES:
        if os.path.exists(p):
            try:
                return ImageFont.truetype(p, size)
            except Exception:
                pass
    return ImageFont.load_default()

def canvas(size, maskable=False):
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    pad = int(size * (0.14 if maskable else 0.03))
    d.rounded_rectangle([pad, pad, size - pad, size - pad], radius=int(size * (0.0 if maskable else 0.22)),
                        fill=(11, 58, 91, 255))
    d.text((size / 2, size * 0.42), "Г", font=font(int(size * 0.42)), fill=(255, 255, 255, 255), anchor="mm")
    d.text((size / 2, size * 0.79), "ГЛАС", font=font(int(size * 0.13)), fill=(188, 214, 230, 255), anchor="mm")
    cx, cy, cr = size * 0.74, size * 0.30, size * 0.10
    d.ellipse([cx - cr, cy - cr, cx + cr, cy + cr], fill=(15, 157, 118, 255))
    d.line([(cx - cr * .5, cy), (cx - cr * .1, cy + cr * .45), (cx + cr * .55, cy - cr * .42)],
           fill=(255, 255, 255, 255), width=max(2, int(size * 0.022)), joint="curve")
    return img

out = "assets/icons"
for s, name, mk in [(192, "icon-192.png", False), (512, "icon-512.png", False), (512, "icon-maskable-512.png", True)]:
    canvas(s, mk).save(os.path.join(out, name)); print("saved", name)
