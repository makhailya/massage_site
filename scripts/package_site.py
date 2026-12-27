"""Build a static publication artifact from an explicit path list."""
import argparse
import html
import json
import shutil
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[1]
PAGES = "https://makhailya.github.io/"
COMMON = (
    "index.html", "404.html", "sitemap.xml", "google77f3108c0e058c36.html",
    "assets/fonts/OFL-Onest.txt", "assets/fonts/OFL-Unbounded.txt",
    "assets/fonts/onest-latin-cyrillic.woff2", "assets/fonts/unbounded-latin-cyrillic.woff2",
    "assets/images/favicon.svg",
)
MASSAGE = (
    "massage/index.html", "js/legacy-massage.js", "js/warm-serenity.js", "css/style.css",
    "assets/fonts/OFL-Cormorant-Garamond.txt",
    "assets/fonts/cormorant-garamond-cyrillic.woff2",
    "assets/fonts/cormorant-garamond-latin.woff2",
    "assets/images/warm-hero.jpg", "assets/images/warm-hero.webp",
    "assets/images/warm-hero-mobile.webp",
    "assets/images/zen-hero-desktop.webp", "assets/images/zen-hero-mobile.webp", "assets/images/zen-hero-desktop.jpg",
    "assets/images/zen-hero-tablet.webp", "assets/images/zen-hero-compact.webp", "assets/images/zen-hero-wide.webp",
    "assets/images/massage-poster.webp",
    "assets/video/massage-intro.mp4",
    "assets/video/massage-preview.mp4",
    "assets/images/reviews/review-anton-2023-06-14.webp",
    "assets/images/reviews/review-irina-2023-04-18.webp",
    "assets/images/reviews/review-ksenia-2023-04-26.webp",
    "assets/images/reviews/review-olga-2024-08-29.webp",
    "assets/images/reviews/review-tm-2025-07-14.webp",
    "assets/images/hero.jpg", "assets/images/hero-360.webp",
    "assets/images/hero-576.webp", "assets/images/hero-675.webp",
    "assets/images/gift-certificate.jpg", "assets/images/gift-certificate.webp",
    "assets/images/finale-desktop.webp", "assets/images/finale-mobile.webp",
    "assets/images/social.jpg", "assets/images/social-selector.jpg",
    "assets/images/social-selector.svg", "assets/images/repair-devices.svg",
)
REPAIR = ("css/repair.css", "assets/images/social-repair.jpg")

# SPA-011: production runtime, loaded lazily by the HTML-first Hero. Dev tools excluded.
SCENE_RUNTIME = (
    "js/hero-motion.js", "js/content-motion.js", "js/finale-camera.js", "js/scene/config.js", "js/scene/boot.js", "js/scene/app.js",
    "js/scene/core/scroll.js",
    "js/scene/core/lifecycle.js", "js/scene/core/loop.js",
    "js/scene/core/quality.js", "js/scene/core/host.js",
    "js/scene/world/materials.js", "js/scene/world/lighting.js",
    "js/scene/world/camera.js", "js/scene/world/stones.js", "js/scene/world/stone-layouts.baked.js",
    "js/scene/world/hero-scene.js",
    "js/scene/world/candle.js", "js/scene/world/water.js", "js/scene/world/reflections.js", "js/scene/world/steam.js",
    "js/scene/shaders/flame.js", "js/scene/shaders/water.js", "js/scene/shaders/steam.js",
    "js/vendor/three/three.module.js", "js/vendor/three/three.core.js",
    "js/vendor/three/LICENSE",
)


def https_base(value):
    parts = urlsplit(value)
    if (parts.scheme != "https" or not parts.hostname or parts.username is not None
            or parts.query or parts.fragment or not value.endswith("/")
            or any(not (char.isascii() and (char.isalnum() or char in ":/.-_")) for char in value)):
        raise argparse.ArgumentTypeError("Use an HTTPS site URL with a trailing slash")
    return value


def validate_output(output, root=ROOT):
    resolved = output.resolve()
    if resolved.is_relative_to(root.resolve()) or resolved.exists():
        raise ValueError("Output must be a new directory outside the source tree")
    return resolved


def package_site(output, public_url=None, repair_url=None, extra_files=(), root=ROOT):
    """Copy the allowlisted site into a new directory and rewrite absolute URLs."""
    root = Path(root).resolve()
    output = validate_output(output, root)
    massage = (root / "massage").is_dir()
    original = PAGES + ("massage_site/" if massage else "repair_site/")
    public_url = public_url or original
    if repair_url and (not massage or any(
            repair_url.startswith(url) for url in (original, public_url))):
        raise ValueError("Repair destination must be on a separate site")

    files = list(COMMON)
    files += list(MASSAGE + ("assets/images/social-repair.jpg",) if massage
                  else REPAIR + ("assets/images/repair-devices.svg",))
    if massage and not repair_url:
        files += ["repair/index.html", "css/repair.css"]
    if massage:
        files += list(SCENE_RUNTIME)
    files += list(extra_files)
    if len(files) != len(set(files)):
        raise ValueError("Duplicate file in package manifest")
    for name in files:
        source = root / name
        if source.resolve() != source or not source.is_file():
            raise ValueError(f"Expected a regular source file: {name}")
        destination = output / name
        destination.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(source, destination)

    if repair_url:
        target = html.escape(repair_url, quote=True)
        (output / "repair").mkdir()
        (output / "repair/index.html").write_text(f"""<!doctype html>
<html lang="ru">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Сайт ремонта техники переехал</title>
  <link rel="canonical" href="{target}">
  <script defer src="../js/legacy-repair.js"></script>
</head>
<body>
  <main>
    <h1>Сайт ремонта техники переехал</h1>
    <p><a href="{target}">Перейти на сайт ремонта техники</a></p>
  </main>
</body>
</html>
""", encoding="utf-8")
        (output / "js/legacy-repair.js").write_text(
            f"const destination = new URL({json.dumps(repair_url)});\n"
            "destination.hash = window.location.hash;\n"
            "window.location.replace(destination.href);\n", encoding="utf-8",
        )
        sitemap = output / "sitemap.xml"
        sitemap.write_text(sitemap.read_text(encoding="utf-8").replace(
            f"  <url><loc>{original}repair/</loc></url>\n", ""
        ), encoding="utf-8")

    for path in [*output.rglob("*.html"), output / "sitemap.xml"]:
        if repair_url and path == output / "repair/index.html":
            continue
        content = path.read_text(encoding="utf-8")
        path.write_text(content.replace(original, public_url), encoding="utf-8")

    if urlsplit(public_url).path == "/":
        (output / "robots.txt").write_text(
            f"User-agent: *\nAllow: /\nSitemap: {public_url}sitemap.xml\n", encoding="utf-8"
        )
    return output


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path, help="new directory outside the source tree")
    parser.add_argument("--public-url", type=https_base)
    parser.add_argument("--repair-url", type=https_base, help="verified destination for the legacy repair page")
    args = parser.parse_args()
    try:
        package_site(args.output, public_url=args.public_url, repair_url=args.repair_url)
    except ValueError as error:
        parser.error(str(error))


if __name__ == "__main__":
    main()
