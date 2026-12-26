"""Tests for static packaging and dependency checks (SPA-002)."""
import shutil
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))

import check_site  # noqa: E402
import package_scene_lab  # noqa: E402
import package_site  # noqa: E402


@pytest.fixture()
def production(tmp_path):
    return package_site.package_site(tmp_path / "public")


@pytest.fixture()
def lab(tmp_path):
    return package_scene_lab.package_lab(tmp_path / "lab-preview")


def test_production_package_passes_checks_and_excludes_scene_and_dev(production, capsys):
    check_site.check(production)
    out = capsys.readouterr().out
    assert "OK:" in out and "0 JS imports" in out
    files = sorted(p.relative_to(production).as_posix() for p in production.rglob("*") if p.is_file())
    assert len(files) == 40
    assert not any(f.startswith(("dev/", "js/scene/", "js/vendor/")) for f in files)
    assert not any(f.endswith(("demo-scene.js", "debug-hud.js", "OrbitControls.js")) for f in files)
    index = (production / "index.html").read_text(encoding="utf-8")
    assert "three" not in index.lower().replace("three.js", "") or "three.module" not in index
    assert "js/scene" not in index and "boot.js" not in index and "three.module.js" not in index


def test_production_package_is_deterministic_allowlist(production):
    files = {p.relative_to(production).as_posix() for p in production.rglob("*") if p.is_file()}
    expected = (set(package_site.COMMON) | set(package_site.MASSAGE)
                | {"repair/index.html", "css/repair.css", "assets/images/social-repair.jpg"})
    assert files == expected


def test_scene_runtime_manifest_files_exist_but_are_not_in_production(production):
    for name in package_site.SCENE_RUNTIME:
        assert (ROOT / name).is_file(), name
        assert not (production / name).exists(), name


def test_lab_package_contains_explicit_manifest_only(lab):
    check_site.check(lab, allow_dev=True)
    files = sorted(p.relative_to(lab).as_posix() for p in lab.rglob("*") if p.is_file())
    for name in package_scene_lab.LAB_FILES:
        assert (lab / name).is_file(), name
    assert not any(f.startswith(("tests/", "docs/", ".git/", "node_modules/", "scripts/")) for f in files)
    assert not any(f.endswith((".md", ".py")) for f in files)


def test_lab_package_is_rejected_as_production(lab):
    with pytest.raises(SystemExit, match="Dev-only files must not be published"):
        check_site.check(lab)


def test_missing_js_module_fails(lab):
    (lab / "js/scene/core/host.js").unlink()
    with pytest.raises(SystemExit, match=r"Broken JS import: js/scene/app\.js: \./core/host\.js"):
        check_site.check(lab, allow_dev=True)


def test_missing_css_resource_fails(lab):
    target = lab / "css/style.css"
    target.write_text('@font-face { src: url("../assets/fonts/missing-font.woff2"); }\n'
                      + target.read_text(encoding="utf-8"), encoding="utf-8")
    with pytest.raises(SystemExit, match=r"Broken CSS resource: css/style\.css: \.\./assets/fonts/missing-font\.woff2"):
        check_site.check(lab, allow_dev=True)


def test_missing_dynamic_import_literal_fails(lab):
    (lab / "js/scene/app.js").unlink()
    with pytest.raises(SystemExit, match=r"Broken JS import: js/scene/boot\.js: \./app\.js"):
        check_site.check(lab, allow_dev=True)


def test_root_absolute_import_is_rejected(production):
    target = production / "js/warm-serenity.js"
    target.write_text("import '/js/scene/app.js';\n" + target.read_text(encoding="utf-8"), encoding="utf-8")
    with pytest.raises(SystemExit, match="Root-absolute JS import"):
        check_site.check(production)


def test_root_absolute_css_resource_is_rejected(production):
    target = production / "css/style.css"
    target.write_text('@font-face { src: url("/assets/fonts/onest-latin-cyrillic.woff2"); }\n'
                      + target.read_text(encoding="utf-8"), encoding="utf-8")
    with pytest.raises(SystemExit, match="Root-absolute CSS resource"):
        check_site.check(production)


def test_unresolved_bare_import_without_importmap_fails(lab):
    html = lab / "dev/scene-lab/index.html"
    text = html.read_text(encoding="utf-8")
    start = text.index('<script type="importmap">')
    end = text.index("</script>", start) + len("</script>")
    html.write_text(text[:start] + text[end:], encoding="utf-8")
    with pytest.raises(SystemExit, match="Unresolved bare JS import"):
        check_site.check(lab, allow_dev=True)


def test_project_subpath_package_and_links(tmp_path):
    out = package_site.package_site(
        tmp_path / "subpath",
        public_url="https://example.test/massage_site/",
    )
    check_site.check(out)
    assert 'href="https://example.test/massage_site/"' in (out / "index.html").read_text(encoding="utf-8")
    assert "https://makhailya.github.io/massage_site/" not in (out / "index.html").read_text(encoding="utf-8")
    # Every local runtime reference must stay relative for the project subpath.
    for html_file in out.rglob("*.html"):
        text = html_file.read_text(encoding="utf-8")
        assert 'src="/' not in text and 'href="/' not in text, html_file
    lab_out = package_scene_lab.package_lab(
        tmp_path / "subpath-lab",
        public_url="https://example.test/massage_site/",
    )
    check_site.check(lab_out, allow_dev=True)
    lab_html = (lab_out / "dev/scene-lab/index.html").read_text(encoding="utf-8")
    assert '"../../js/vendor/three/three.module.js"' in lab_html


def test_external_runtime_urls_are_rejected(lab):
    target = lab / "js/scene/app.js"
    target.write_text(target.read_text(encoding="utf-8")
                      + "\nconst ext = import('https://cdn.example.com/three.js');\n", encoding="utf-8")
    with pytest.raises(SystemExit, match="External JS import is not allowed"):
        check_site.check(lab, allow_dev=True)


def test_missing_extra_file_is_reported(tmp_path):
    with pytest.raises(ValueError, match="Expected a regular source file"):
        package_site.package_site(tmp_path / "broken", extra_files=("js/scene/missing.js",))


def test_dev_exclusion_keeps_production_clean_after_copying_lab(tmp_path, production, lab):
    shutil.copytree(lab / "dev", production / "dev")
    with pytest.raises(SystemExit, match="Dev-only files must not be published"):
        check_site.check(production)
