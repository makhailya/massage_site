"""SPA-007 visual evidence and matched M4 GPU/rAF matrix; dev-only."""

import argparse
import importlib.util
import json
import subprocess
import sys
import tempfile
from pathlib import Path

from playwright.sync_api import sync_playwright

SPEC = importlib.util.spec_from_file_location(
    "ritual_qa", Path(__file__).with_name("spa-006-qa.py")
)
h = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(h)

# The shared runner measures the same frame scope as SPA-006.
h.GPU = h.GPU.replace(
    "app.testRipple();lastRipple",
    "(ripple==='steam'?app.testSteamInteraction():app.testRipple());lastRipple",
)
h.PACING = h.PACING.replace(
    "app.testRipple();lastRipple",
    "(ripple==='steam'?app.testSteamInteraction():app.testRipple());lastRipple",
)
h.PACING = h.PACING.replace(
    "water:s.world.waterDiagnostics??null",
    "steam:s.world.steamDiagnostics??null,water:s.world.waterDiagnostics??null",
)


def capture(
    browser, base, out, file, width, height, config, *, mobile=False, freeze=False
):
    context = browser.new_context(
        viewport={"width": width, "height": height},
        device_scale_factor=1,
        is_mobile=mobile,
        has_touch=mobile,
    )
    page = context.new_page()
    try:
        errors = h.prepare(page, h.url(base, **config))
        page.wait_for_timeout(800)
        if freeze:
            page.evaluate("""() => {const a=window.__sceneLab.boot.app;a.setPaused(true);
            a.world.setMotionEnabled(false);a.setCameraProgress(0);a.setCameraMode('CINEMATIC',{immediate:true});a.requestRender();}""")
        page.screenshot(path=str(out / file))
        state = page.evaluate("""() => {const s=window.__sceneLab.getState();return {quality:s.tier,camera:s.cameraMode,host:s.host,
            steam:s.world.steam,steamDiagnostics:s.world.steamDiagnostics,info:s.info};}""")
        assert not errors, errors
        return dict(file=file, viewport=[width, height], state=state, errors=errors)
    finally:
        context.close()


def steam_count(page):
    return page.evaluate(
        "window.__sceneLab.getState().world.steamDiagnostics.eventCount"
    )


def touch_plume(page):
    # Project the diagnosed plume center, then send actual browser mouse movement/click.
    point = page.evaluate("""() => {const a=window.__sceneLab.boot.app,d=a.getSnapshot().world.steamDiagnostics;
      const point=d.interactionPoint;if(point && Number.isFinite(point.x) && Number.isFinite(point.y))return [point.x,point.y];
      const p=d.sourcePositions?.[0]; if(!p)return null;
      const r=a.domElement.getBoundingClientRect();const v=a.camera.position.clone().fromArray(p);v.y+=.55;
      v.project(a.camera);return [r.left+(v.x+1)*r.width/2,r.top+(1-v.y)*r.height/2];}""")
    before = steam_count(page)
    if (
        point
        and 0 < point[0] < page.viewport_size["width"]
        and 0 < point[1] < page.viewport_size["height"]
    ):
        page.mouse.move(*point)
        page.mouse.click(*point)
        if steam_count(page) > before:
            return True
    # Actual cursor scan across the narrow upper-center plume in the detail view.
    w, hgt = page.viewport_size["width"], page.viewport_size["height"]
    for y in (0.20, 0.30, 0.40, 0.50, 0.60):
        for x in (0.46, 0.52, 0.58, 0.64, 0.70, 0.76):
            page.mouse.move(w * x, hgt * y)
            page.mouse.click(w * x, hgt * y)
            if steam_count(page) > before:
                return True
    return False


def record(
    browser,
    base,
    out,
    name,
    w,
    hgt,
    settings,
    duration,
    *,
    mobile=False,
    interactive=False,
    presets=False,
):
    with tempfile.TemporaryDirectory(prefix="spa007-video-") as tmp:
        context = browser.new_context(
            viewport={"width": w, "height": hgt},
            device_scale_factor=1,
            is_mobile=mobile,
            has_touch=mobile,
            record_video_dir=tmp,
            record_video_size={"width": w, "height": hgt},
        )
        page = context.new_page()
        video = page.video
        events = None
        try:
            errors = h.prepare(page, h.url(base, **settings))
            page.wait_for_timeout(900)
            if interactive:
                before = steam_count(page)
                for _ in range(3):
                    assert touch_plume(page), "No real pointer hit in steam"
                    page.wait_for_timeout(2800)
                events = steam_count(page) - before
                assert events >= 3, events
                page.wait_for_timeout(1800)
            elif presets:
                for preset in ("SOFT", "NATURAL", "THERMAL", "CINEMATIC"):
                    page.evaluate(
                        """async p=>{const {STEAM_PRESETS}=await import('/massage_site/js/scene/config.js');
                        window.__sceneLab.boot.applySteam(STEAM_PRESETS[p]);
                        let label=document.getElementById('qa-preset');
                        if(!label){label=document.createElement('span');label.id='qa-preset';label.style.cssText='position:fixed;top:24px;left:24px;color:#eddfca;font:24px system-ui;z-index:9999';document.body.appendChild(label);}
                        label.textContent=p;}""",
                        preset,
                    )
                    page.wait_for_timeout(5000)
            else:
                page.wait_for_timeout(duration * 1000)
            assert not errors, errors
        finally:
            context.close()
        subprocess.run(
            [
                "ffmpeg",
                "-y",
                "-v",
                "error",
                "-ss",
                "1.5",
                "-i",
                str(video.path()),
                "-t",
                str(duration),
                "-an",
                "-c:v",
                "libx264",
                "-preset",
                "fast",
                "-crf",
                "23",
                "-pix_fmt",
                "yuv420p",
                "-movflags",
                "+faststart",
                str(out / name),
            ],
            check=True,
        )
        return dict(
            file=name,
            viewport=[w, hgt],
            camera=settings.get("camera", "CINEMATIC"),
            events=events,
            errors=errors,
            bytes=(out / name).stat().st_size,
        )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--baseline", type=Path)
    parser.add_argument("--browser", type=Path, required=True)
    parser.add_argument("--mode", choices=("perf", "visual", "all"), default="all")
    parser.add_argument("--case", help="filter GPU case")
    args = parser.parse_args()
    args.out.mkdir(parents=True, exist_ok=True)
    qa = {"task": "SPA-007", "checks": [], "videos": []}
    metrics = {"task": "SPA-007", "measurements": []}
    with tempfile.TemporaryDirectory(prefix="spa007-evidence-") as parent:
        dest = Path(parent) / "massage_site"
        subprocess.run(
            [sys.executable, str(h.ROOT / "scripts/package_scene_lab.py"), str(dest)],
            check=True,
        )
        subprocess.run(
            [
                sys.executable,
                str(h.ROOT / "scripts/check_site.py"),
                "--allow-dev",
                str(dest),
            ],
            check=True,
        )
        with h.serve(parent) as base, sync_playwright() as pw:
            browser = pw.chromium.launch(
                headless=True,
                executable_path=str(args.browser),
                args=["--use-angle=metal", "--ignore-gpu-blocklist", "--enable-gpu"],
            )
            qa["browser"] = metrics["browser"] = browser.version
            try:
                if args.mode in ("perf", "all"):
                    if args.baseline and not args.case:
                        with h.serve(args.baseline) as old:
                            for dpr in (1, 2):
                                for tier in h.TIERS:
                                    row = h.measure(
                                        browser, old, tier, dpr, {}, "SPA-006"
                                    )
                                    metrics["measurements"].append(row)
                                    print(json.dumps(row), flush=True)
                    jobs = [
                        (tier, dpr, {}, "full", False)
                        for dpr in (1, 2)
                        for tier in h.TIERS
                    ]
                    jobs.extend(
                        ("HIGH", 2, s, label, interaction)
                        for label, s, interaction in [
                            ("disabled", dict(steam=0), False),
                            ("stone", dict(waterDensity=0, hazeDensity=0), False),
                            ("mist", dict(stoneDensity=0, hazeDensity=0), False),
                            ("haze", dict(stoneDensity=0, waterDensity=0), False),
                            ("full-ripples", {}, True),
                            ("full-steam-interaction", {}, "steam"),
                        ]
                    )
                    for tier, dpr, settings, label, interaction in jobs:
                        if args.case and args.case != label:
                            continue
                        row = h.measure(
                            browser, base, tier, dpr, settings, label, interaction
                        )
                        metrics["measurements"].append(row)
                        print(json.dumps(row), flush=True)
                if args.mode in ("visual", "all"):
                    if args.baseline:
                        with h.serve(args.baseline) as old:
                            qa["checks"].append(
                                capture(
                                    browser,
                                    old,
                                    args.out,
                                    "baseline-frozen.png",
                                    1672,
                                    941,
                                    dict(quality="ULTRA"),
                                    freeze=True,
                                )
                            )
                        qa["checks"].append(
                            capture(
                                browser,
                                base,
                                args.out,
                                "steam-off-frozen.png",
                                1672,
                                941,
                                dict(quality="ULTRA", steam=0),
                                freeze=True,
                            )
                        )
                    cases = [
                        (
                            "02-stone-steam.png",
                            1672,
                            941,
                            dict(waterDensity=0, hazeDensity=0),
                            False,
                        ),
                        (
                            "03-water-mist.png",
                            1672,
                            941,
                            dict(camera="WATER", stoneDensity=0, hazeDensity=0),
                            False,
                        ),
                        (
                            "04-ambient-haze.png",
                            1672,
                            941,
                            dict(stoneDensity=0, waterDensity=0),
                            False,
                        ),
                        (
                            "05-full-atmosphere.png",
                            1672,
                            941,
                            dict(quality="ULTRA"),
                            False,
                        ),
                        ("06-mobile.png", 390, 844, dict(camera="MOBILE"), True),
                        ("06b-mobile-430.png", 430, 932, dict(camera="MOBILE"), True),
                        (
                            "steam-detail.png",
                            1280,
                            720,
                            dict(camera="STEAM", quality="ULTRA"),
                            False,
                        ),
                    ]
                    cases.extend(
                        (
                            f"preset-{p.lower()}.png",
                            1280,
                            800,
                            dict(steamPreset=p),
                            False,
                        )
                        for p in ("SOFT", "NATURAL", "THERMAL", "CINEMATIC")
                    )
                    cases.extend(
                        (f"tier-{p.lower()}.png", 1280, 800, dict(quality=p), False)
                        for p in h.TIERS
                    )
                    for file, w, hgt, settings, mobile in cases:
                        qa["checks"].append(
                            capture(
                                browser,
                                base,
                                args.out,
                                file,
                                w,
                                hgt,
                                settings,
                                mobile=mobile,
                            )
                        )
                        print("Captured", file, flush=True)
                    for (
                        file,
                        w,
                        hgt,
                        settings,
                        duration,
                        mobile,
                        interactive,
                        presets,
                    ) in [
                        (
                            "01-full-cinematic.mp4",
                            1280,
                            720,
                            dict(steamPreset="NATURAL"),
                            27,
                            False,
                            False,
                            False,
                        ),
                        (
                            "02-stone-steam.mp4",
                            1280,
                            720,
                            dict(camera="STEAM", waterDensity=0, hazeDensity=0),
                            10,
                            False,
                            False,
                            False,
                        ),
                        (
                            "03-thermal-water.mp4",
                            1280,
                            720,
                            dict(camera="WATER", steamPreset="THERMAL"),
                            10,
                            False,
                            False,
                            False,
                        ),
                        (
                            "04-interactive-steam.mp4",
                            1280,
                            720,
                            dict(camera="STEAM"),
                            10,
                            False,
                            True,
                            False,
                        ),
                        (
                            "05-mobile.mp4",
                            390,
                            844,
                            dict(camera="MOBILE"),
                            10,
                            True,
                            False,
                            False,
                        ),
                        (
                            "06-presets-comparison.mp4",
                            1280,
                            720,
                            dict(camera="CINEMATIC"),
                            20,
                            False,
                            False,
                            True,
                        ),
                    ]:
                        qa["videos"].append(
                            record(
                                browser,
                                base,
                                args.out,
                                file,
                                w,
                                hgt,
                                settings,
                                duration,
                                mobile=mobile,
                                interactive=interactive,
                                presets=presets,
                            )
                        )
                        print("Recorded", file, flush=True)
            finally:
                browser.close()
                if args.mode in ("perf", "all"):
                    (args.out / "performance.json").write_text(
                        json.dumps(metrics, indent=2)
                    )
                if args.mode in ("visual", "all"):
                    (args.out / "browser-qa.json").write_text(json.dumps(qa, indent=2))


if __name__ == "__main__":
    main()
