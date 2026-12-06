#!/usr/bin/env python3
"""Hush — 生成 popup 网易云磁贴的彩色底图（src/assets/tile-color.jpg）。

底图不是生成的，是**从一张现成的 mesh gradient 壁纸里裁的**：
  ~/Pictures/20250901_Mac.png（6016×3900，彩虹 mesh gradient）
按磁贴的长宽比（200×64 ≈ 3.13:1）裁一条 6016×1925 的横带，取「橙 → 黄 → 绿 →
青 → 蓝」都在的那一段（y=900 起），再轻微压暗 + 提饱和 ——
压暗是因为白 logo 要压得住亮黄绿，提饱和是为了缩到 200px 宽之后不发灰。

换图 / 换区段只改下面三个常量。用法：python3 tools/gen-popup-art.py
输出：src/assets/tile-color.jpg（400×128 = 磁贴的 2x）
"""

import os

from PIL import Image, ImageEnhance

SRC = os.path.expanduser('~/Pictures/20250901_Mac.png')
CROP_Y = 1500        # 横带起点（用户挑的第三段：暖橙 → 黄 → 绿 → 青 → 蓝）
BAND_ASPECT = 200 / 64  # 磁贴长宽比

OUT = os.path.join(os.path.dirname(__file__), '..', 'src', 'assets', 'tile-color.jpg')

src = Image.open(SRC).convert('RGB')
w, h = src.size
band_h = round(w / BAND_ASPECT)
band_h = min(band_h, h - CROP_Y)

crop = src.crop((0, CROP_Y, w, CROP_Y + band_h))

# 先降到 2x 尺寸再做调色：小图上调色更接近最终观感
crop = crop.resize((400, 128), Image.LANCZOS)
crop = ImageEnhance.Brightness(crop).enhance(0.88)   # 压暗：白 logo 才压得住
crop = ImageEnhance.Color(crop).enhance(1.08)        # 提一点饱和，别缩完发灰
crop.save(OUT, quality=94, subsampling=0, optimize=True)
print('wrote', OUT, crop.size)
