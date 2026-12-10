"""
生成微信小程序 tabBar 图标

微信原生 tabBar 只接受本地 PNG/JPG（不接受 SVG、不支持网络地址），
文件名与尺寸无强约束，但官方建议 81x81、单张 <40KB。

做法：先在 4 倍画布上绘制（324px），再用 LANCZOS 缩小到 81px，
边缘比直接画 81px 平滑得多。线宽按 81px 基准给，缩放后自动等比。

输出：miniprogram/assets/tab/<name>.png 与 <name>-active.png
"""

from pathlib import Path
from PIL import Image, ImageDraw

OUT = Path("miniprogram/assets/tab")
OUT.mkdir(parents=True, exist_ok=True)

BASE = 81
SS = 4                      # 超采样倍数
S = BASE * SS               # 实际绘制画布 324
STROKE = 22                 # 线宽（324 画布下的像素）
NORMAL = (0x8C, 0x84, 0x78, 255)
ACTIVE = (0xD8, 0x4E, 0x14, 255)
CLEAR = (0, 0, 0, 0)


def canvas():
    img = Image.new("RGBA", (S, S), CLEAR)
    return img, ImageDraw.Draw(img)


def seg(d, p1, p2, color, w=STROKE):
    """直线 + 两端圆头"""
    d.line([p1, p2], fill=color, width=w)
    for (x, y) in (p1, p2):
        d.ellipse([x - w / 2, y - w / 2, x + w / 2, y + w / 2], fill=color)


def ring(d, cx, cy, r, color, w=STROKE):
    d.ellipse([cx - r, cy - r, cx + r, cy + r], outline=color, width=w)


def arc(d, cx, cy, r, start, end, color, w=STROKE):
    d.arc([cx - r, cy - r, cx + r, cy + r], start=start, end=end, fill=color, width=w)
    # PIL 的 arc 端点是方的，补圆头
    import math
    for deg in (start, end):
        a = math.radians(deg)
        x, y = cx + r * math.cos(a), cy + r * math.sin(a)
        d.ellipse([x - w / 2, y - w / 2, x + w / 2, y + w / 2], fill=color)


def icon_today(color):
    """今日：太阳"""
    img, d = canvas()
    ring(d, 162, 162, 52, color)
    import math
    for i in range(8):
        a = math.radians(i * 45)
        seg(d, (162 + 84 * math.cos(a), 162 + 84 * math.sin(a)),
                (162 + 116 * math.cos(a), 162 + 116 * math.sin(a)), color, STROKE - 4)
    return img


def icon_guides(color):
    """教程：摊开的书"""
    img, d = canvas()
    # 书脊
    seg(d, (162, 78), (162, 256), color, STROKE - 4)
    # 左右两页：外框 + 底部
    seg(d, (162, 78), (74, 96), color, STROKE - 4)
    seg(d, (162, 78), (250, 96), color, STROKE - 4)
    seg(d, (74, 96), (74, 246), color, STROKE - 4)
    seg(d, (250, 96), (250, 246), color, STROKE - 4)
    seg(d, (74, 246), (156, 262), color, STROKE - 4)
    seg(d, (250, 246), (168, 262), color, STROKE - 4)
    # 两行文字线
    seg(d, (100, 146), (140, 152), color, STROKE - 8)
    seg(d, (184, 152), (224, 146), color, STROKE - 8)
    return img


def icon_channels(color):
    """渠道：广播/RSS 信号"""
    img, d = canvas()
    d.ellipse([70, 210, 106, 246], fill=color)
    cx, cy = 88, 228
    arc(d, cx, cy, 86, 270, 360, color, STROKE - 2)
    arc(d, cx, cy, 150, 270, 360, color, STROKE - 2)
    return img


def icon_stats(color):
    """复盘：柱状图"""
    img, d = canvas()
    for x, top in ((68, 168), (144, 122), (220, 76)):
        d.rounded_rectangle([x, top, x + 46, 262], radius=23, fill=color)
    return img


def icon_mine(color):
    """我的：人像"""
    img, d = canvas()
    ring(d, 162, 116, 50, color)
    arc(d, 162, 306, 92, 180, 360, color)
    return img


ICONS = {
    "today": icon_today,
    "guides": icon_guides,
    "channels": icon_channels,
    "stats": icon_stats,
    "mine": icon_mine,
}

for name, fn in ICONS.items():
    for suffix, color in (("", NORMAL), ("-active", ACTIVE)):
        img = fn(color)
        small = img.resize((BASE, BASE), Image.LANCZOS)
        path = OUT / f"{name}{suffix}.png"
        small.save(path, "PNG", optimize=True)
        print(f"{path}  {path.stat().st_size / 1024:.1f} KB")

print("完成")