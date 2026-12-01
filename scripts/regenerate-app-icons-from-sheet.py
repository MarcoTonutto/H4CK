#!/usr/bin/env python3
"""Split the official 4×4 app-icon sheet and optically center logos.

Backgrounds are never stripped or inpainted: we only translate each whole tile
so the logo's content center sits in the middle of the rounded square.
"""
from __future__ import annotations

from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_SHEET = ROOT / "apps/web/public/icons/source/app-icons-sheet-v2.png"
OUT_APPS = ROOT / "apps/web/public/icons/apps"
OUT_FUTURE = ROOT / "apps/web/public/icons/future"
OUT_SIZE = 256

SLUGS = [
    "store",
    "userfaces",
    "moneybank",
    "workworkwork",
    "h4ck",
    "serverhub",
    "bigblackmarket",
    "borsa",
    "entrepeniour",
    "ai-agents",
    "globalnews24",
    "note",
    "email",
    "casyno",
    "amarket",
    "lover",
]
SHIPPED = {
    "store",
    "userfaces",
    "moneybank",
    "workworkwork",
    "h4ck",
    "serverhub",
    "bigblackmarket",
}


def is_sheet(rgb, ref=(208, 208, 210), tol=20) -> bool:
    r, g, b = (int(x) for x in rgb)
    if max(r, g, b) - min(r, g, b) > 20:
        return False
    return abs(r - ref[0]) <= tol and abs(g - ref[1]) <= tol and abs(b - ref[2]) <= tol


def extract_tile(cell: np.ndarray) -> np.ndarray:
    """Crop the main squircle only (ignore neighbor-corner crumbs in the gutter)."""
    h, w, _ = cell.shape
    ref = np.median(
        [cell[0, 0], cell[0, -1], cell[-1, 0], cell[-1, -1]], axis=0
    )
    mask = np.zeros((h, w), dtype=bool)
    for y in range(h):
        for x in range(w):
            if not is_sheet(cell[y, x], ref):
                mask[y, x] = True
    # Largest connected non-sheet blob = this cell's icon (drops neighbor crumbs)
    comps = _components(mask, min_area=max(80, int(h * w * 0.02)))
    if not comps:
        ys, xs = np.where(mask)
        minx, maxx = int(xs.min()), int(xs.max()) + 1
        miny, maxy = int(ys.min()), int(ys.max()) + 1
    else:
        ys = [p[0] for p in comps[0]]
        xs = [p[1] for p in comps[0]]
        minx, maxx = min(xs), max(xs) + 1
        miny, maxy = min(ys), max(ys) + 1
    side = max(maxx - minx, maxy - miny)
    cx, cy = (minx + maxx) / 2, (miny + maxy) / 2
    left = max(0, min(int(round(cx - side / 2)), w - side))
    top = max(0, min(int(round(cy - side / 2)), h - side))
    tile = cell[top : top + side, left : left + side].copy()

    # Stronger inset to drop sheet AA / gutter fringe, then scale back.
    inset = max(5, side // 28)
    core = tile[inset : side - inset, inset : side - inset]
    out = np.array(
        Image.fromarray(core)
        .resize((side, side), Image.Resampling.LANCZOS)
        .convert("RGB"),
        copy=True,
    )

    # Scrub sheet-gray only on the rim (neighbor gutter crumbs / AA).
    # Do not touch interior pixels — light icon backgrounds (e.g. MoneyBank)
    # can look like the sheet and must stay intact.
    th, tw, _ = out.shape
    rim = max(3, min(th, tw) // 16)
    for y in range(th):
        for x in range(tw):
            on_rim = y < rim or x < rim or y >= th - rim or x >= tw - rim
            if not on_rim:
                continue
            if not (
                is_sheet(out[y, x], ref, tol=22)
                or is_sheet(out[y, x], (208, 208, 210), tol=22)
            ):
                continue
            ix = int(x + (tw / 2 - x) * 0.7)
            iy = int(y + (th / 2 - y) * 0.7)
            ix = min(max(ix, 0), tw - 1)
            iy = min(max(iy, 0), th - 1)
            # Walk further inward if the first sample is still sheet gray.
            for _ in range(rim + 6):
                sample = out[iy, ix]
                if not (
                    is_sheet(sample, ref, tol=22)
                    or is_sheet(sample, (208, 208, 210), tol=22)
                ):
                    out[y, x] = sample
                    break
                ix = min(max(int(ix + (tw / 2 - ix) * 0.35), 0), tw - 1)
                iy = min(max(int(iy + (th / 2 - iy) * 0.35), 0), th - 1)
            else:
                out[y, x] = out[th // 2, tw // 2]
    return out


def border_fade(h: int, w: int, frac: float = 0.16) -> np.ndarray:
    fade = np.ones((h, w), dtype=np.float32)
    m = max(4, int(h * frac))
    ramp = np.linspace(0.0, 1.0, m, dtype=np.float32)
    fade[:m, :] *= ramp[:, None]
    fade[-m:, :] *= ramp[::-1, None]
    fade[:, :m] *= ramp[None, :]
    fade[:, -m:] *= ramp[None, ::-1]
    return fade


def _components(mask: np.ndarray, min_area: int):
    from collections import deque

    h, w = mask.shape
    visited = np.zeros_like(mask)
    comps: list[list[tuple[int, int]]] = []
    for y in range(h):
        for x in range(w):
            if not mask[y, x] or visited[y, x]:
                continue
            q = deque([(y, x)])
            visited[y, x] = True
            comp = [(y, x)]
            while q:
                cy, cx = q.popleft()
                for ny, nx in (
                    (cy - 1, cx),
                    (cy + 1, cx),
                    (cy, cx - 1),
                    (cy, cx + 1),
                ):
                    if (
                        0 <= ny < h
                        and 0 <= nx < w
                        and mask[ny, nx]
                        and not visited[ny, nx]
                    ):
                        visited[ny, nx] = True
                        q.append((ny, nx))
                        comp.append((ny, nx))
            if len(comp) >= min_area:
                comps.append(comp)
    comps.sort(key=len, reverse=True)
    return comps


def content_bbox(arr: np.ndarray):
    """Logo content bbox (detection only). Adaptive to dark/light/gradient tiles."""
    h, w, _ = arr.shape
    a = arr.astype(np.float32)
    fade = border_fade(h, w, 0.14)
    lum = 0.2126 * a[:, :, 0] + 0.7152 * a[:, :, 1] + 0.0722 * a[:, :, 2]
    chroma = np.max(a, axis=2) - np.min(a, axis=2)
    med_lum = float(np.median(lum[fade > 0.5]))

    rad = max(7, h // 10)
    blur = np.asarray(
        Image.fromarray(arr).filter(ImageFilter.GaussianBlur(radius=rad)),
        dtype=np.float32,
    )
    residual = np.linalg.norm(a - blur, axis=2)

    best = None
    for pct in (80, 82, 78, 84, 76):
        if med_lum < 95:
            # Dark tiles (H4CK / ServerHub): logo = bright or saturated ink
            l_thr = float(np.percentile(lum[fade > 0.5], pct))
            c_thr = float(np.percentile(chroma[fade > 0.5], max(70, pct - 5)))
            mask = ((lum >= l_thr) | (chroma >= c_thr)) & (fade > 0.4)
        elif med_lum > 185:
            # Light tiles (MoneyBank): logo = darker ink (low luminance percentile)
            l_thr = float(np.percentile(lum[fade > 0.5], max(8, 100 - pct)))
            mask = (lum <= l_thr) & (fade > 0.4)
        else:
            # Gradients / mid tiles: residual vs soft bg
            thr = max(10.0, float(np.percentile(residual, pct)))
            mask = (residual >= thr) & (fade > 0.35)

        img = Image.fromarray((mask.astype(np.uint8) * 255))
        img = img.filter(ImageFilter.MinFilter(3)).filter(ImageFilter.MaxFilter(3))
        mask = np.asarray(img) > 127
        comps = _components(mask, min_area=max(40, int(h * w * 0.003)))
        if not comps:
            continue
        keep = np.zeros_like(mask)
        top = len(comps[0])
        for comp in comps:
            if keep.any() and len(comp) < top * 0.25:
                break
            for y, x in comp:
                keep[y, x] = True
            if keep.mean() > 0.28:
                break
        ys, xs = np.where(keep)
        if len(xs) < 30:
            continue
        bbox = (int(xs.min()), int(ys.min()), int(xs.max()), int(ys.max()))
        cover = ((bbox[2] - bbox[0] + 1) * (bbox[3] - bbox[1] + 1)) / (h * w)
        bw, bh = bbox[2] - bbox[0] + 1, bbox[3] - bbox[1] + 1
        aspect = min(bw, bh) / max(bw, bh)
        if cover > 0.86 or aspect < 0.18:
            score = -10.0
        else:
            margins = [
                bbox[0] / w,
                bbox[1] / h,
                (w - 1 - bbox[2]) / w,
                (h - 1 - bbox[3]) / h,
            ]
            score = (1.0 - cover) + sum(margins) + aspect
        cand = (score, bbox, float(keep.mean()), cover)
        if best is None or cand[0] > best[0]:
            best = cand
    if best is None:
        return None
    return best[1], best[2], best[3]


def center_logo(arr: np.ndarray):
    """Translate the whole tile so logo bbox center is centered. Keeps backgrounds."""
    h, w, _ = arr.shape
    info = content_bbox(arr)
    if info is None:
        return arr, 0, 0, False, None
    bbox, _frac, cover = info
    if cover > 0.86:
        return arr, 0, 0, False, bbox
    minx, miny, maxx, maxy = bbox
    gcx, gcy = (minx + maxx) / 2.0, (miny + maxy) / 2.0
    # Stronger correction toward bbox center (still whole-tile translate; bg kept).
    dx = int(round(0.85 * ((w - 1) / 2 - gcx)))
    dy = int(round(0.85 * ((h - 1) / 2 - gcy)))
    lim = int(h * 0.28)
    dx = int(np.clip(dx, -lim, lim))
    dy = int(np.clip(dy, -lim, lim))
    if abs(dx) < 2 and abs(dy) < 2:
        return arr, dx, dy, False, bbox
    yy, xx = np.indices((h, w))
    # Inward pad: never replicate the outermost fringe (sheet crumbs / AA).
    pad = max(4, h // 28)
    out = arr[
        np.clip(yy - dy, pad, h - 1 - pad),
        np.clip(xx - dx, pad, w - 1 - pad),
    ]
    return out, dx, dy, True, bbox


def export_rgb(arr: np.ndarray, size: int) -> Image.Image:
    im = Image.fromarray(arr, "RGB")
    # Mild overscan buries any leftover edge AA after translate.
    over = 1.08
    side = int(round(size * over))
    scaled = im.resize((side, side), Image.Resampling.LANCZOS)
    o = (side - size) // 2
    return scaled.crop((o, o, o + size, o + size))


def regenerate(sheet_path: Path = DEFAULT_SHEET, media_dir: Path | None = None) -> None:
    sheet = np.asarray(Image.open(sheet_path).convert("RGB"))
    if sheet.shape[0] != 1024 or sheet.shape[1] != 1024:
        raise SystemExit(f"expected 1024×1024 sheet, got {sheet.shape}")

    OUT_APPS.mkdir(parents=True, exist_ok=True)
    OUT_FUTURE.mkdir(parents=True, exist_ok=True)

    for i, slug in enumerate(SLUGS):
        row, col = divmod(i, 4)
        cell = sheet[row * 256 : (row + 1) * 256, col * 256 : (col + 1) * 256]
        tile = extract_tile(cell)
        centered, dx, dy, moved, bbox = center_logo(tile)
        out = export_rgb(centered, OUT_SIZE)
        dest = OUT_APPS if slug in SHIPPED else OUT_FUTURE
        path = dest / f"{slug}.png"
        out.save(path, format="PNG", optimize=True, compress_level=9)
        if media_dir is not None:
            mdir = media_dir / ("apps" if slug in SHIPPED else "future")
            mdir.mkdir(parents=True, exist_ok=True)
            out.save(mdir / f"{slug}.png", format="PNG", optimize=True, compress_level=9)
        print(
            f"{slug:16s} dx={dx:+4d} dy={dy:+4d} moved={moved} bbox={bbox} -> {path}"
        )


if __name__ == "__main__":
    import argparse

    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--sheet", type=Path, default=DEFAULT_SHEET)
    p.add_argument(
        "--media",
        type=Path,
        default=None,
        help="Optional project media/app-icons dir to mirror outputs",
    )
    args = p.parse_args()
    regenerate(args.sheet, args.media)
