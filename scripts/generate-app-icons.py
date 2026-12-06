"""Generate the Plain Food SVG and opaque PNG app icons using Pillow."""
from collections.abc import Sequence
from pathlib import Path

from PIL import Image, ImageDraw

PUBLIC = Path(__file__).resolve().parents[1] / "apps/web/public"
SAGE, CREAM, RIM, FOREST = "#d9e7da", "#f9f8ee", "#668371", "#345646"
FORK = "M42 82v27q0 13 13 13t13-13V82M55 82v92"
CHECK = ((119, 128), (136, 146), (167, 110))


def write_svg() -> None:
    check = " ".join(f"{x},{y}" for x, y in CHECK)
    (PUBLIC / "plain-food-icon.svg").write_text(
        f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256">
  <rect width="256" height="256" fill="{SAGE}"/>
  <circle cx="144" cy="128" r="60" fill="{CREAM}"/>
  <circle cx="144" cy="128" r="46" fill="none" stroke="{RIM}" stroke-width="4"/>
  <g fill="none" stroke="{FOREST}" stroke-linecap="round" stroke-linejoin="round">
    <path d="{FORK}" stroke-width="8"/>
    <polyline points="{check}" stroke-width="11"/>
  </g>
</svg>
''',
        encoding="utf-8",
    )


def render_icon(size: int) -> Image.Image:
    # Supersample the same geometry for each size to keep edges smooth.
    scale = 8
    image = Image.new("RGB", (256 * scale, 256 * scale), SAGE)
    draw = ImageDraw.Draw(image)

    def point(x: float, y: float) -> tuple[float, float]:
        return x * scale, y * scale

    def stroke(points: Sequence[tuple[float, float]], width: int) -> None:
        coordinates = [point(x, y) for x, y in points]
        raster_width = width * scale
        draw.line(coordinates, fill=FOREST, width=raster_width, joint="curve")
        radius = raster_width / 2
        for x, y in (coordinates[0], coordinates[-1]):
            draw.ellipse((x - radius, y - radius, x + radius, y + radius), fill=FOREST)

    draw.ellipse((*point(84, 68), *point(204, 188)), fill=CREAM)
    draw.ellipse((*point(96, 80), *point(192, 176)), outline=RIM, width=4 * scale)

    # The two rounded shoulders follow the same quadratic curves as the SVG.
    shoulder: list[tuple[float, float]] = [(42, 82), (42, 109)]
    for step in range(1, 25):
        t = step / 24
        shoulder.append((42 + 13 * t ** 2, 109 + 26 * t - 13 * t ** 2))
    for step in range(1, 25):
        t = step / 24
        shoulder.append((55 + 26 * t - 13 * t ** 2, 122 - 13 * t ** 2))
    shoulder.append((68, 82))
    stroke(shoulder, 8)
    stroke([(55, 82), (55, 174)], 8)
    stroke(CHECK, 11)

    return image.resize((size, size), Image.Resampling.LANCZOS)


if __name__ == "__main__":
    write_svg()
    for size in (180, 192, 512):
        render_icon(size).save(PUBLIC / f"plain-food-{size}.png", optimize=True)
    print("Generated Plain Food SVG and opaque 180, 192, and 512 pixel icons.")
