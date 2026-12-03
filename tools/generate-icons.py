"""Generate dependency-free PNG app icons. Run: python3 tools/generate-icons.py"""

import math
import struct
import zlib
from pathlib import Path


def segment_distance(x, y, ax, ay, bx, by):
    t = max(0, min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2)))
    return math.hypot(x - (ax + t * (bx - ax)), y - (ay + t * (by - ay)))


def chunk(kind, data):
    return struct.pack('!I', len(data)) + kind + data + struct.pack('!I', zlib.crc32(kind + data) & 0xFFFFFFFF)


def make_icon(size):
    rows = bytearray()
    for py in range(size):
        rows.append(0)
        y = (py + 0.5) / size
        for px in range(size):
            x = (px + 0.5) / size
            corner = min(x, 1 - x, y, 1 - y)
            rounded = corner >= .18 or math.hypot(max(.18 - x, 0, x - .82), max(.18 - y, 0, y - .82)) <= .18
            if not rounded:
                color = (0, 0, 0, 0)
            elif (segment_distance(x, y, .28, .31, .72, .31) < .034 or
                  segment_distance(x, y, .50, .31, .50, .72) < .034):
                color = (250, 247, 239, 255)
            elif abs(y - (.80 + .025 * math.sin((x - .20) * 13))) < .013 and .20 < x < .80:
                color = (239, 170, 132, 255)
            else:
                color = (33, 93, 97, 255)
            rows.extend(color)
    png = b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('!2I5B', size, size, 8, 6, 0, 0, 0))
    png += chunk(b'IDAT', zlib.compress(bytes(rows), 9)) + chunk(b'IEND', b'')
    Path(f'assets/icon-{size}.png').write_bytes(png)


for icon_size in (180, 192, 512):
    make_icon(icon_size)
