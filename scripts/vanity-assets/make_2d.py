#!/usr/bin/env python3
"""Generate 2D vanity images and card art as webp."""
from __future__ import annotations

import os
from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "../.."))
IMG = os.path.join(ROOT, "apps/web/public/vanity/specials/images")
CARDS = os.path.join(ROOT, "apps/web/public/vanity/cards")
os.makedirs(IMG, exist_ok=True)
os.makedirs(CARDS, exist_ok=True)

PALETTES = [
    ((18, 12, 28), (255, 80, 160), (80, 220, 255)),
    ((8, 18, 22), (40, 220, 140), (255, 210, 70)),
    ((22, 10, 10), (255, 90, 40), (255, 220, 120)),
    ((10, 14, 32), (120, 90, 255), (255, 255, 255)),
    ((16, 16, 16), (212, 175, 55), (255, 255, 220)),
]


def font(size: int):
    for path in (
        "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
        "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf",
    ):
        if os.path.exists(path):
            return ImageFont.truetype(path, size)
    return ImageFont.load_default()


def paint_icon(draw: ImageDraw.ImageDraw, kind: str, box, colors):
    x0, y0, x1, y1 = box
    cx, cy = (x0 + x1) // 2, (y0 + y1) // 2
    a, b = colors
    if "coupe" in kind or "taxi" in kind or "van" in kind or "limo" in kind or "sedan" in kind or "suv" in kind or "truck" in kind:
        draw.rounded_rectangle((x0 + 18, cy - 18, x1 - 18, cy + 22), 12, fill=a)
        draw.polygon([(x0 + 40, cy - 18), (x0 + 70, cy - 48), (x1 - 70, cy - 48), (x1 - 40, cy - 18)], fill=b)
        draw.ellipse((x0 + 36, cy + 12, x0 + 68, cy + 44), fill=(20, 20, 20))
        draw.ellipse((x1 - 68, cy + 12, x1 - 36, cy + 44), fill=(20, 20, 20))
    elif "kart" in kind or "scooter" in kind or "bike" in kind:
        draw.ellipse((x0 + 30, cy + 8, x0 + 78, cy + 56), outline=a, width=8)
        draw.ellipse((x1 - 78, cy + 8, x1 - 30, cy + 56), outline=a, width=8)
        draw.line((x0 + 54, cy + 32, cx, cy - 20, x1 - 54, cy + 32), fill=b, width=8)
    elif "rolex" in kind:
        draw.ellipse((cx - 54, cy - 54, cx + 54, cy + 54), outline=a, width=10)
        draw.ellipse((cx - 38, cy - 38, cx + 38, cy + 38), fill=(20, 20, 16))
        draw.line((cx, cy, cx, cy - 24), fill=b, width=4)
        draw.line((cx, cy, cx + 18, cy + 8), fill=b, width=4)
    elif "skull" in kind:
        draw.ellipse((cx - 48, cy - 52, cx + 48, cy + 28), fill=a)
        draw.rectangle((cx - 28, cy + 18, cx + 28, cy + 48), fill=a)
        draw.ellipse((cx - 28, cy - 18, cx - 8, cy + 4), fill=(10, 10, 10))
        draw.ellipse((cx + 8, cy - 18, cx + 28, cy + 4), fill=(10, 10, 10))
    elif "orb" in kind or "egg" in kind or "pod" in kind or "ball" in kind:
        draw.ellipse((cx - 50, cy - 50, cx + 50, cy + 50), fill=a)
        draw.ellipse((cx - 22, cy - 28, cx + 6, cy - 4), fill=b)
    elif "dildo" in kind:
        draw.rounded_rectangle((cx - 16, cy - 62, cx + 16, cy + 40), 16, fill=a)
        draw.ellipse((cx - 28, cy + 28, cx + 28, cy + 62), fill=b)
    elif "chicken" in kind or "duck" in kind:
        draw.ellipse((cx - 40, cy - 10, cx + 36, cy + 40), fill=a)
        draw.ellipse((cx + 10, cy - 40, cx + 50, cy), fill=a)
        draw.polygon([(cx + 46, cy - 22), (cx + 70, cy - 14), (cx + 46, cy - 6)], fill=b)
    elif "potion" in kind or "vial" in kind or "capsule" in kind or "jar" in kind or "bottle" in kind:
        draw.rectangle((cx - 12, cy - 58, cx + 12, cy - 36), fill=b)
        draw.rounded_rectangle((cx - 32, cy - 36, cx + 32, cy + 52), 12, fill=a)
    else:
        draw.rounded_rectangle((cx - 52, cy - 52, cx + 52, cy + 52), 18, fill=a)
        draw.regular_polygon((cx, cy, 28), 6, fill=b)


def make_special(item_id: str, name: str, index: int) -> None:
    bg, a, b = PALETTES[index % len(PALETTES)]
    im = Image.new("RGB", (512, 512), bg)
    draw = ImageDraw.Draw(im)
    draw.rectangle((16, 16, 496, 496), outline=a, width=6)
    paint_icon(draw, item_id, (40, 40, 472, 400), (a, b))
    draw.text((28, 430), name, fill=(240, 240, 240), font=font(28))
    im.save(os.path.join(IMG, f"{item_id}.webp"), "WEBP", quality=86)


def make_card(card_id: str, name: str, index: int) -> None:
    bg, a, b = PALETTES[index % len(PALETTES)]
    im = Image.new("RGB", (768, 1024), bg)
    draw = ImageDraw.Draw(im)
    for i in range(18):
        inset = 12 + i * 8
        color = a if i % 2 == 0 else b
        draw.rectangle((inset, inset, 768 - inset, 1024 - inset), outline=color, width=3)
    draw.rounded_rectangle((70, 90, 698, 760), 28, fill=(8, 8, 12), outline=a, width=8)
    paint_icon(draw, card_id, (120, 160, 648, 680), (a, b))
    draw.text((80, 800), "ULTRA RARE", fill=b, font=font(36))
    draw.text((80, 860), name, fill=(255, 255, 255), font=font(48))
    im.save(os.path.join(CARDS, f"{card_id}.webp"), "WEBP", quality=90)


SPECIALS = [
    ("midnight-coupe", "Midnight Coupe"),
    ("chrome-taxi", "Chrome Taxi"),
    ("rust-van", "Rust Van"),
    ("gold-limo", "Gold Limo"),
    ("mini-kart", "Mini Kart"),
    ("night-scooter", "Night Scooter"),
    ("pickup-truck", "Pickup Truck"),
    ("sports-bike", "Sports Bike"),
    ("hover-sedan", "Hover Sedan"),
    ("armored-suv", "Armored SUV"),
    ("gold-rolex", "Gold Rolex"),
    ("crystal-skull", "Crystal Skull"),
    ("cursed-amulet", "Cursed Amulet"),
    ("floating-orb", "Floating Orb"),
    ("dragon-egg", "Dragon Egg"),
    ("rubber-chicken", "Rubber Chicken"),
    ("whoopee-cushion", "Whoopee Cushion"),
    ("party-dildo", "Party Dildo"),
    ("pixel-dust-jar", "Pixel Dust Jar"),
    ("neon-capsule", "Neon Capsule"),
    ("glow-mushroom-vial", "Glow Mushroom Vial"),
    ("disco-ball", "Disco Ball"),
    ("toy-rocket", "Toy Rocket"),
    ("gold-bar", "Gold Bar"),
    ("lava-lamp", "Lava Lamp"),
    ("moon-potion", "Moon Potion"),
    ("haunted-mirror", "Haunted Mirror"),
    ("lucky-horseshoe", "Lucky Horseshoe"),
    ("banana-phone", "Banana Phone"),
    ("inflatable-flamingo", "Inflatable Flamingo"),
    ("cursed-floppy", "Cursed Floppy"),
    ("diamond-grill", "Diamond Grill"),
    ("wizard-hat", "Wizard Hat"),
    ("alien-pod", "Alien Pod"),
    ("gold-rubber-duck", "Gold Rubber Duck"),
    ("glitter-bomb", "Glitter Bomb"),
    ("tiny-castle", "Tiny Castle"),
    ("glow-stick-pack", "Glow Stick Pack"),
    ("mystery-briefcase", "Mystery Briefcase"),
    ("cassette-mixtape", "Cassette Mixtape"),
    ("hollow-mask", "Hollow Mask"),
    ("lightning-bottle", "Lightning Bottle"),
    ("unicorn-horn", "Unicorn Horn"),
    ("pirate-coin", "Pirate Coin"),
    ("jetpack", "Jetpack"),
    ("magic-eight-ball", "Magic Eight Ball"),
    ("neon-sneakers", "Neon Sneakers"),
    ("trophy-toilet", "Trophy Toilet"),
    ("cosmic-donut", "Cosmic Donut"),
    ("diamond-pizza", "Diamond Pizza"),
]

CARDS_LIST = [
    ("ultra-midnight-vault", "Midnight Vault"),
    ("ultra-ghost-ledger", "Ghost Ledger"),
    ("ultra-crown-of-static", "Crown of Static"),
    ("ultra-last-backup", "Last Backup"),
    ("ultra-null-saint", "Null Saint"),
]


def main() -> None:
    for i, (item_id, name) in enumerate(SPECIALS):
        make_special(item_id, name, i)
    for i, (card_id, name) in enumerate(CARDS_LIST):
        make_card(card_id, name, i)
    print(f"wrote {len(SPECIALS)} specials and {len(CARDS_LIST)} cards")


if __name__ == "__main__":
    main()
