from pathlib import Path
from PIL import Image, ImageDraw

root = Path(__file__).resolve().parents[1]
for size in (192, 512, 180):
    scale = 4
    n = size * scale
    image = Image.new("RGB", (n, n), "#183c30")
    draw = ImageDraw.Draw(image)
    def box(coords):
        return tuple(round(x * n) for x in coords)
    for coords in ((.25,.32,.37,.49),(.39,.23,.50,.42),
                   (.53,.23,.64,.42),(.66,.32,.77,.49)):
        draw.ellipse(box(coords), fill="#dcebb8")
    points = [(0.30,.64),(.33,.56),(.42,.48),(.50,.46),(.58,.48),
              (.67,.56),(.70,.64),(.68,.71),(.61,.73),(.51,.69),
              (.41,.73),(.34,.71)]
    draw.polygon([(round(x*n),round(y*n)) for x,y in points], fill="#dcebb8")
    image.resize((size,size), Image.Resampling.LANCZOS).save(root/"assets"/f"kennel-icon-{size}.png")
