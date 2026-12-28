"""Turns a drawing into a picture of sand: rows of letters, one letter per grain.
    python3 tools/level/sand.py <picture> <letters, the background first> <out.txt> [preview.png] [grains across, default 80] [grains down, default 60]
Needs Pillow. A colour with too few grains for a truck goes to its neighbours."""
import sys
from collections import Counter
from PIL import Image

COLOURS = {
    'B': (20, 105, 240), 'O': (245, 122, 20), 'W': (244, 244, 244), 'N': (74, 44, 26), 'G': (76, 184, 30),
    'P': (240, 49, 155), 'Y': (255, 198, 26), 'C': (31, 178, 242), 'V': (139, 43, 226), 'R': (224, 38, 31),
}
FEWEST = 0.018

source, letters, out = sys.argv[1:4]
preview = sys.argv[4] if len(sys.argv) > 4 else None
across = int(sys.argv[5]) if len(sys.argv) > 5 else 80
down = int(sys.argv[6]) if len(sys.argv) > 6 else 60

picture = Image.open(source).convert('RGB')
width, height = picture.size
# A brown line along the bottom edge is a frame, not sand.
while sum(abs(a - b) < 60 for x in range(0, width, 8) for a, b in [(picture.getpixel((x, height - 1))[0], COLOURS["N"][0])]) > 0.8 * width / 8 and height > 10:
    height -= 1
# The whole drawing stays: what is missing at the sides or on top is background.
wide = max(width, height * across // down)
tall = wide * down // across
canvas = Image.new("RGB", (wide, tall), picture.getpixel((6, 6)))
canvas.paste(picture.crop((0, 0, width, height)), ((wide - width) // 2, tall - height))
picture, left, top = canvas, 0, 0
FINE = 6
picture = picture.crop((left, top, left + wide, top + tall)).resize((across * FINE, down * FINE), Image.BOX)
pixels = picture.load()


def nearest(colour, among):
    return min(among, key=lambda letter: sum((a - b) ** 2 for a, b in zip(colour, COLOURS[letter])))


def grain(x, y, among):
    votes = Counter(nearest(pixels[x * FINE + i, y * FINE + j], among) for i in range(FINE) for j in range(FINE))
    # The outline is thin: a third of a grain is enough for it to stay a line.
    if votes['N'] >= FINE * FINE * 0.36:
        return 'N'
    return votes.most_common(1)[0][0]


among = list(letters)
while True:
    rows = [[grain(x, y, among) for x in range(across)] for y in range(down)]
    counts = Counter(letter for row in rows for letter in row)
    rare = [letter for letter in among if counts[letter] < FEWEST * across * down]
    if not rare:
        break
    among.remove(min(rare, key=lambda letter: counts[letter]))

# Single grains lying alone in another colour join it.
for _ in range(2):
    for y in range(down):
        for x in range(across):
            around = [rows[j][i] for j in range(max(0, y - 1), min(down, y + 2)) for i in range(max(0, x - 1), min(across, x + 2)) if (i, j) != (x, y)]
            if around.count(rows[y][x]) == 0:
                rows[y][x] = Counter(around).most_common(1)[0][0]

with open(out, 'w') as file:
    file.write('\n'.join(''.join(row) for row in rows) + '\n')
print(source, dict(Counter(letter for row in rows for letter in row)))
if preview:
    small = Image.new('RGB', (across, down))
    small.putdata([COLOURS[letter] for row in rows for letter in row])
    small.resize((across * 8, down * 8), Image.NEAREST).save(preview)
