"""Render Google's official four-color "G" mark to assets/images/google-g.png.

react-native-svg is not installed, so the app ships a PNG. Needs Pillow (pip install pillow). Run: python3 scripts/make_google_g.py
The paths are Google's 48x48 sign-in mark; shapes are filled at 8x and downsampled for smooth edges.
"""
import re
from pathlib import Path

from PIL import Image, ImageDraw

SIZE = 96
SCALE = 8
PARTS = [
    ("#4285F4", "M45.12 24.5c0-1.56-.14-3.06-.4-4.5H24v8.51h11.84c-.51 2.75-2.06 5.08-4.39 6.64v5.52h7.11c4.16-3.83 6.56-9.47 6.56-16.17z"),
    ("#34A853", "M24 46c5.94 0 10.92-1.97 14.56-5.33l-7.11-5.52c-1.97 1.32-4.49 2.1-7.45 2.1-5.73 0-10.58-3.87-12.31-9.07H4.34v5.7C7.96 41.07 15.4 46 24 46z"),
    ("#FBBC05", "M11.69 28.18C11.25 26.86 11 25.45 11 24s.25-2.86.69-4.18v-5.7H4.34C2.85 17.09 2 20.45 2 24c0 3.55.85 6.91 2.34 9.88l7.35-5.7z"),
    ("#EA4335", "M24 10.75c3.23 0 6.13 1.11 8.41 3.29l6.31-6.31C34.91 4.18 29.93 2 24 2 15.4 2 7.96 6.93 4.34 14.12l7.35 5.7c1.73-5.2 6.58-9.07 12.31-9.07z"),
]
ARGS = {"m": 2, "l": 2, "h": 1, "v": 1, "c": 6, "s": 4, "z": 0}


def bezier(p0, p1, p2, p3, steps=24):
    return [
        tuple(
            (1 - t) ** 3 * p0[i] + 3 * (1 - t) ** 2 * t * p1[i] + 3 * (1 - t) * t**2 * p2[i] + t**3 * p3[i]
            for i in (0, 1)
        )
        for t in (n / steps for n in range(1, steps + 1))
    ]


def polygon(path):
    points, cur, start, last_ctrl = [], (0.0, 0.0), (0.0, 0.0), None
    for cmd, body in re.findall(r"([MmLlHhVvCcSsZz])([^MmLlHhVvCcSsZz]*)", path):
        nums = [float(n) for n in re.findall(r"-?\d*\.?\d+", body)]
        rel, op, size = cmd.islower(), cmd.lower(), ARGS[cmd.lower()]
        for at in range(0, max(len(nums), 1), size or 1):
            a = nums[at : at + size]
            ox, oy = cur if rel else (0.0, 0.0)
            if op == "m":
                cur = start = (ox + a[0], oy + a[1])
                points.append(cur)
                op = "l"
            elif op == "l":
                cur = (ox + a[0], oy + a[1])
                points.append(cur)
            elif op == "h":
                cur = (ox + a[0], cur[1])
                points.append(cur)
            elif op == "v":
                cur = (cur[0], oy + a[0])
                points.append(cur)
            elif op in "cs":
                if op == "c":
                    c1, c2, end = (ox + a[0], oy + a[1]), (ox + a[2], oy + a[3]), (ox + a[4], oy + a[5])
                else:
                    c1 = (2 * cur[0] - last_ctrl[0], 2 * cur[1] - last_ctrl[1]) if last_ctrl else cur
                    c2, end = (ox + a[0], oy + a[1]), (ox + a[2], oy + a[3])
                points += bezier(cur, c1, c2, end)
                cur, last_ctrl = end, c2
                continue
            elif op == "z":
                cur = start
            last_ctrl = None
    return points


def main():
    big = Image.new("RGBA", (SIZE * SCALE, SIZE * SCALE), (0, 0, 0, 0))
    draw = ImageDraw.Draw(big)
    k = SIZE * SCALE / 48
    for color, path in PARTS:
        draw.polygon([(x * k, y * k) for x, y in polygon(path)], fill=color)
    out = Path(__file__).resolve().parent.parent / "assets" / "images" / "google-g.png"
    big.resize((SIZE, SIZE), Image.LANCZOS).save(out, optimize=True)
    print(out)


if __name__ == "__main__":
    main()
