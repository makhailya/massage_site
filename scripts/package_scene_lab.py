"""Build a dev-only preview package: production site + Scene Lab + 3D runtime.

This package is for local review only. It is never uploaded by GitHub Pages:
pages.yml only runs scripts/package_site.py. The explicit manifest below keeps
the preview limited to files needed by dev/scene-lab and excludes tests, docs,
Git metadata and any other repository content.
"""
import argparse
from pathlib import Path

import package_site

LAB_FILES = (
    "dev/scene-lab/index.html",
    "dev/scene-lab/lab.css",
    "dev/scene-lab/lab.js",
    "dev/scene-lab/debug-hud.js",
    "js/scene/config.js",
    "js/scene/boot.js",
    "js/scene/app.js",
    "js/scene/core/lifecycle.js",
    "js/scene/core/loop.js",
    "js/scene/core/quality.js",
    "js/scene/core/host.js",
    "js/scene/world/materials.js",
    "js/scene/world/lighting.js",
    "js/scene/world/camera.js",
    "js/scene/world/stones.js",
    "js/scene/world/hero-scene.js",
    "js/scene/world/candle.js",
    "js/scene/world/water.js",
    "js/scene/world/reflections.js",
    "js/scene/world/steam.js",
    "js/scene/shaders/flame.js",
    "js/scene/shaders/water.js",
    "js/scene/shaders/steam.js",
    "js/vendor/three/three.module.js",
    "js/vendor/three/three.core.js",
    "js/vendor/three/addons/controls/OrbitControls.js",
    "js/vendor/three/LICENSE",
)


def package_lab(output, public_url=None, repair_url=None, root=package_site.ROOT):
    return package_site.package_site(
        output,
        public_url=public_url,
        repair_url=repair_url,
        extra_files=LAB_FILES,
        root=root,
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path, help="new directory outside the source tree")
    parser.add_argument("--public-url", type=package_site.https_base)
    parser.add_argument("--repair-url", type=package_site.https_base)
    args = parser.parse_args()
    try:
        package_lab(args.output, public_url=args.public_url, repair_url=args.repair_url)
    except ValueError as error:
        parser.error(str(error))


if __name__ == "__main__":
    main()
