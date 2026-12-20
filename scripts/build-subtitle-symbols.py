"""生成字幕补字字体。输入为 npm pack @fontsource/noto-sans-symbols-2@5.3.1 解压后的 package 目录。
运行 uv run --with fonttools --with brotli scripts/build-subtitle-symbols.py <package>
"""
import base64
import shutil
import sys
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont

source = Path(sys.argv[1])
dest = Path(__file__).resolve().parents[1] / 'src/renderer/src/styles/fonts'
font = TTFont(source / 'files/noto-sans-symbols-2-symbols-400-normal.woff2', recalcTimestamp=False)
base = TTFont(dest / 'notoSansSC-medium.woff2')
assert base['head'].unitsPerEm == font['head'].unitsPerEm

# 只补主字体缺少的字符，避免接管标点或改变原有字宽。
base_chars = base.getBestCmap()
builder = subset.Subsetter()
builder.populate(unicodes=[c for c in font.getBestCmap() if c > 127 and c not in base_chars])
builder.subset(font)
# 原字体下行高度较大，混排会把双语字幕的上一行顶高。
for table, keys in [('OS/2', 'usWinAscent usWinDescent sTypoAscender sTypoDescender sTypoLineGap'),
                    ('hhea', 'ascent descent lineGap')]:
    for key in keys.split():
        setattr(font[table], key, getattr(base[table], key))
for name in font['name'].names:
    if name.nameID in (1, 3, 4, 6, 16):
        name.string = 'MarchenSymbols'.encode(name.getEncoding())
font["name"].setName((source / "LICENSE").read_text(encoding="utf8"), 13, 3, 1, 0x409)
font.save(dest / 'symbols.woff2')
# 每个码点占一位，供桌面端只查询两份内置字体均未覆盖的字符。
codes = set(base_chars) | set(font.getBestCmap())
coverage = bytearray(max(codes) // 8 + 1)
for code in codes:
    coverage[code // 8] |= 1 << (code % 8)
(dest / 'subtitle-coverage.txt').write_text(base64.b64encode(coverage).decode() + '\n')
shutil.copyfile(source / 'LICENSE', dest / 'symbols.OFL.txt')
