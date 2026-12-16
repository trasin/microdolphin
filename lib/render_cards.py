#!/usr/bin/env python3
"""Render 9:16 storyboard cards with Pillow (no browser, no network)."""
import json
import math
import os
import random
import sys
from PIL import Image, ImageDraw, ImageFilter, ImageFont

W, H = 1080, 1920

FONT_MEDIUM = "/System/Library/Fonts/STHeiti Medium.ttc"
FONT_LIGHT = "/System/Library/Fonts/STHeiti Light.ttc"
FONT_SONG = "/System/Library/Fonts/Supplemental/Songti.ttc"
FONT_FALLBACKS = [FONT_MEDIUM, FONT_LIGHT, FONT_SONG]

STYLE_PALETTES = {
    "反转短剧": ((20, 10, 30), (120, 22, 62), (251, 113, 133), (251, 191, 36)),
    "口播干货": ((6, 26, 23), (8, 86, 66), (52, 211, 153), (250, 204, 21)),
    "带货种草": ((34, 18, 8), (126, 66, 8), (245, 158, 11), (253, 230, 138)),
    "品牌故事": ((12, 18, 30), (30, 58, 95), (147, 197, 253), (226, 232, 240)),
    "知识科普": ((8, 22, 36), (10, 70, 100), (103, 232, 249), (167, 139, 250)),
}


def pick_font(size, weight="medium"):
    order = [FONT_LIGHT, FONT_SONG, FONT_MEDIUM] if weight == "light" else [FONT_MEDIUM, FONT_SONG, FONT_LIGHT]
    for path in order + FONT_FALLBACKS:
        if os.path.exists(path):
            try:
                return ImageFont.truetype(path, size)
            except Exception:
                continue
    return ImageFont.load_default()


def hex_to_rgb(hex_str, default=(251, 113, 133)):
    if not hex_str:
        return default
    s = str(hex_str).strip().lstrip("#")
    if len(s) == 3:
        s = "".join(c * 2 for c in s)
    if len(s) != 6:
        return default
    try:
        return tuple(int(s[i:i + 2], 16) for i in (0, 2, 4))
    except ValueError:
        return default


def gradient(top, bottom, w, h, accent, angle=1.0):
    """Vertical-ish diagonal gradient + radial glows, computed per row for speed."""
    base = Image.new("RGB", (w, h), top)
    px = base.load()
    for y in range(h):
        ty = y / max(1, h - 1)
        ty2 = ty ** 1.2
        r = int(top[0] + (bottom[0] - top[0]) * ty2)
        g = int(top[1] + (bottom[1] - top[1]) * ty2)
        b = int(top[2] + (bottom[2] - top[2]) * ty2)
        for x in range(w):
            tx = x / max(1, w - 1)
            shift = (tx - 0.5) * angle
            px[x, y] = (
                max(0, min(255, int(r + shift * 22))),
                max(0, min(255, int(g + shift * 8))),
                max(0, min(255, int(b + shift * 26))),
            )
    # radial glows as soft circles, blurred
    glow = Image.new("RGB", (w, h), (0, 0, 0))
    gd = ImageDraw.Draw(glow)
    for cx, cy, rad, strength in (
        (int(w * 0.86), int(h * 0.12), 520, 0.52),
        (int(w * 0.08), int(h * 0.86), 620, 0.36),
        (int(w * 0.5), int(h * 0.52), 760, 0.16),
    ):
        color = tuple(int(c * strength) for c in accent)
        gd.ellipse([cx - rad, cy - rad, cx + rad, cy + rad], fill=color)
    glow = glow.filter(ImageFilter.GaussianBlur(180))
    base = Image.blend(base, Image.composite(base, glow, glow.convert("L")), 0.55) if False else ImageChops_screen(base, glow)
    return base


def ImageChops_screen(a, b):
    from PIL import ImageChops
    return ImageChops.screen(a, b)


def add_noise(img, count=900, alpha=18):
    overlay = Image.new("RGBA", img.size, (0, 0, 0, 0))
    od = ImageDraw.Draw(overlay)
    random.seed(7)
    for _ in range(count):
        x = random.randint(0, img.size[0] - 1)
        y = random.randint(0, img.size[1] - 1)
        r = random.choice((1, 1, 2, 2, 3))
        c = random.choice((255, 255, 255, 200, 180))
        od.ellipse([x - r, y - r, x + r, y + r], fill=(c, c, c, alpha))
    return Image.alpha_composite(img.convert("RGBA"), overlay).convert("RGB")


def wrap(draw, text, font, max_width, max_lines=4):
    lines = []
    cur = ""
    for ch in str(text):
        if ch == "\n":
            lines.append(cur)
            cur = ""
            continue
        if not cur and ch == " ":
            continue
        trial = cur + ch
        if draw.textlength(trial, font=font) <= max_width:
            cur = trial
        else:
            lines.append(cur)
            cur = ch
            if len(lines) >= max_lines:
                break
    if cur and len(lines) < max_lines:
        lines.append(cur)
    return lines


def draw_lines(draw, lines, xy, font, fill, line_gap=1.28):
    x, y = xy
    size = int(getattr(font, "size", 40))
    for ln in lines:
        draw.text((x, y), ln, font=font, fill=fill)
        y += int(size * line_gap)
    return y


def rounded(draw, box, radius, fill=None, outline=None, width=2):
    draw.rounded_rectangle(box, radius=radius, fill=fill, outline=outline, width=width)


def base_canvas(palette):
    top, bottom, accent, accent2 = palette
    img = gradient(top, bottom, W, H, accent)
    img = add_noise(img, 700, 16)
    return img.convert("RGBA"), accent, accent2


def pill(draw, xy, text, font, fg, bg, padx=26, pady=12):
    x, y = xy
    tw = draw.textlength(text, font=font)
    size = int(getattr(font, "size", 28))
    box = [x, y, x + int(tw) + padx * 2, y + size + pady * 2]
    rounded(draw, box, (box[3] - box[1]) // 2, fill=bg)
    draw.text((x + padx, y + pady - 2), text, font=font, fill=fg)
    return box


def render_cover(meta, out_path):
    palette = STYLE_PALETTES.get(meta.get("style"), STYLE_PALETTES["反转短剧"])
    accent = hex_to_rgb(meta.get("accent")) if meta.get("accent") else palette[2]
    img, accent, accent2 = base_canvas((palette[0], palette[1], accent, palette[3]))
    draw = ImageDraw.Draw(img)

    # geometric decoration
    for i, (cx, cy, rad) in enumerate(((900, 250, 250), (930, 300, 170), (140, 1700, 300))):
        layer = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        ld = ImageDraw.Draw(layer)
        ld.ellipse([cx - rad, cy - rad, cx + rad, cy + rad], outline=accent + (90 if i == 0 else 55,), width=3 if i == 0 else 2)
        img = Image.alpha_composite(img, layer)
    draw = ImageDraw.Draw(img)

    f_small = pick_font(30, "medium")
    f_mini = pick_font(26, "light")
    f_title = pick_font(112, "medium")
    f_log = pick_font(40, "light")
    f_pill = pick_font(30, "medium")

    # top bar
    draw.ellipse([84, 112, 122, 150], fill=accent + (255,))
    draw.text((138, 110), meta.get("brand", "小海豚"), font=f_small, fill=(255, 255, 255, 235))
    draw.text((84, 176), "LITTLE DOLPHIN / AI VIDEO PIPELINE", font=f_mini, fill=(255, 255, 255, 140))

    # label pill
    pill(draw, (84, 300), f"AI 短视频 · {meta.get('style', '反转短剧')}", f_pill, (12, 12, 16, 255), accent + (240,))

    # title
    title_lines = wrap(draw, meta.get("title", "未命名视频"), f_title, W - 168, 4)
    y = 430
    for ln in title_lines:
        # soft shadow
        draw.text((88, y + 5), ln, font=f_title, fill=(0, 0, 0, 90))
        draw.text((84, y), ln, font=f_title, fill=(255, 255, 255, 250))
        y += 142

    # divider
    draw.rectangle([84, y + 20, 84 + 110, y + 28], fill=accent + (255,))
    y += 84

    log_lines = wrap(draw, meta.get("logline", ""), f_log, W - 190, 4)
    y = draw_lines(draw, log_lines, (84, y), f_log, (255, 255, 255, 205))

    # bottom meta
    bottom_y = H - 260
    draw.line([(84, bottom_y - 50), (W - 84, bottom_y - 50)], fill=(255, 255, 255, 46), width=2)
    draw.ellipse([84, bottom_y + 4, 140, bottom_y + 60], fill=accent + (255,))
    # play triangle
    draw.polygon([(102, bottom_y + 18), (102, bottom_y + 46), (126, bottom_y + 32)], fill=(15, 15, 20, 255))
    count = len(meta.get("scenes") or [])
    dur = meta.get("totalDuration", 0)
    draw.text((162, bottom_y + 2), f"{count} 个镜头 · {dur} 秒", font=f_small, fill=(255, 255, 255, 230))
    draw.text((162, bottom_y + 44), "剧本 · 分镜 · 画面 · 配音 · 剪辑 · 发布", font=f_mini, fill=(255, 255, 255, 150))
    draw.text((84, H - 92), "一键生成 → 自动剪辑 → 多平台同步", font=f_mini, fill=(255, 255, 255, 130))
    img.convert("RGB").save(out_path, "PNG", optimize=True)


def render_scene(meta, scene, out_path):
    palette = STYLE_PALETTES.get(meta.get("style"), STYLE_PALETTES["反转短剧"])
    accent = hex_to_rgb(meta.get("accent")) if meta.get("accent") else palette[2]
    img, accent, accent2 = base_canvas((palette[0], palette[1], accent, palette[3]))
    draw = ImageDraw.Draw(img)

    f_top = pick_font(28, "light")
    f_index = pick_font(130, "medium")
    f_sub = pick_font(34, "medium")
    f_h = pick_font(66, "medium")
    f_body = pick_font(50, "medium")
    f_visual = pick_font(34, "light")
    f_tag = pick_font(28, "medium")

    # huge ghost index
    ghost = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    gd = ImageDraw.Draw(ghost)
    gd.text((640, 120), f"{scene.get('index', 1):02d}", font=pick_font(430, "medium"), fill=(255, 255, 255, 30))
    img = Image.alpha_composite(img, ghost)
    draw = ImageDraw.Draw(img)

    # top bar
    draw.text((84, 92), "小海豚 / 分镜卡", font=f_top, fill=(255, 255, 255, 170))
    total = meta.get("totalScenes") or len(meta.get("scenes") or []) or 1
    tag_text = f"镜头 {scene.get('index', 1):02d} / {total:02d}"
    tag_font = f_tag
    tw = int(draw.textlength(tag_text, font=tag_font)) + 52
    rounded(draw, [W - 84 - tw, 76, W - 84, 142], 33, fill=accent + (245,))
    draw.text((W - 84 - tw + 26, 88), tag_text, font=tag_font, fill=(14, 14, 20, 255))

    # accent line
    draw.rectangle([84, 236, 210, 248], fill=accent + (255,))
    draw.text((232, 222), meta.get("style", "反转短剧"), font=f_sub, fill=(255, 255, 255, 200))

    # scene title
    y = 330
    for ln in wrap(draw, scene.get("title", ""), f_h, W - 168, 2):
        draw.text((84, y + 4), ln, font=f_h, fill=(0, 0, 0, 80))
        draw.text((84, y), ln, font=f_h, fill=(255, 255, 255, 250))
        y += 86
    y += 40

    # narration block
    body_lines = wrap(draw, scene.get("narration", ""), f_body, W - 196, 8)
    rounded(draw, [64, y - 24, W - 64, y + len(body_lines) * 72 + 64], 32, fill=(0, 0, 0, 70))
    draw.rectangle([64, y + 10, 72, y + len(body_lines) * 72 - 14], fill=accent + (255,))
    y = draw_lines(draw, body_lines, (104, y), f_body, (255, 255, 255, 248), 1.44)
    y += 70

    # visual panel
    panel_top = max(y, 1050)
    panel_bottom = min(H - 300, panel_top + 470)
    rounded(draw, [64, panel_top, W - 64, panel_bottom], 36, fill=(255, 255, 255, 18), outline=(255, 255, 255, 46), width=2)
    draw.text((100, panel_top + 28), "画面 / VISUAL", font=pick_font(24, "medium"), fill=accent + (255,))
    vlines = wrap(draw, scene.get("visual", ""), f_visual, W - 220, 7)
    draw_lines(draw, vlines, (100, panel_top + 82), f_visual, (255, 255, 255, 215), 1.5)
    shot = scene.get("shot", "")
    if shot:
        pill(draw, (100, panel_bottom - 86), shot, pick_font(26, "medium"), (16, 16, 22, 255), accent + (235,), 20, 10)

    # footer
    dur = scene.get("duration", 0)
    draw.line([(84, H - 168), (W - 84, H - 168)], fill=(255, 255, 255, 46), width=2)
    draw.text((84, H - 140), "小海豚 · 自动成片流水线", font=f_top, fill=(255, 255, 255, 160))
    dur_text = f"约 {dur} 秒" if dur else ""
    if dur_text:
        bw = int(draw.textlength(dur_text, font=f_top))
        draw.text((W - 84 - bw, H - 140), dur_text, font=f_top, fill=accent + (240,))

    img.convert("RGB").save(out_path, "PNG", optimize=True)


def main():
    if len(sys.argv) != 2:
        print("usage: render_cards.py manifest.json", file=sys.stderr)
        return 2
    with open(sys.argv[1], "r", encoding="utf-8") as fh:
        manifest = json.load(fh)
    out_dir = manifest["outDir"]
    os.makedirs(out_dir, exist_ok=True)
    meta = {
        "title": manifest.get("title", "未命名视频"),
        "logline": manifest.get("logline", ""),
        "style": manifest.get("style", "反转短剧"),
        "accent": manifest.get("accent", ""),
        "brand": manifest.get("brand", "小海豚"),
        "totalDuration": manifest.get("totalDuration", 0),
        "totalScenes": len(manifest.get("scenes", [])),
        "scenes": manifest.get("scenes", []),
    }
    outputs = []
    if manifest.get("cover", True):
        cover_path = os.path.join(out_dir, "cover.png")
        render_cover(meta, cover_path)
        outputs.append(cover_path)
    for i, scene in enumerate(manifest.get("scenes", []), start=1):
        sc = dict(scene)
        sc["index"] = i
        out_path = os.path.join(out_dir, f"scene-{i:02d}.png")
        render_scene(meta, sc, out_path)
        outputs.append(out_path)
    print(json.dumps({"ok": True, "files": outputs}, ensure_ascii=False))


if __name__ == "__main__":
    raise SystemExit(main())
