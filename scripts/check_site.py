"""Validate the static artifact: links, anchors, metadata, JS imports and CSS resources."""
import argparse
import json
import re
from collections import Counter
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import unquote, urljoin, urlsplit
from xml.etree import ElementTree

GOOGLE_VERIFICATION_FILE = "google77f3108c0e058c36.html"
GOOGLE_VERIFICATION_CONTENT = "google-site-verification: google77f3108c0e058c36.html"
DEV_FILES = {"debug-hud.js"}

STATIC_IMPORT_RE = re.compile(r"""^\s*import\s+['"]([^'"]+)['"]""", re.MULTILINE)
FROM_RE = re.compile(r"""\bfrom\s*['"]([^'"]+)['"]""")
DYNAMIC_IMPORT_RE = re.compile(r"""\bimport\s*\(\s*(['"])([^'"]+)\1\s*\)""")
CSS_COMMENT_RE = re.compile(r"/\*.*?\*/", re.DOTALL)
CSS_URL_RE = re.compile(r"""url\(\s*(['"]?)([^'")]+)\1\s*\)""")
CSS_IMPORT_RE = re.compile(r"""@import\s+(?:url\(\s*)?['"]?([^'")\s;]+)""")


class Page(HTMLParser):
    def __init__(self, path):
        super().__init__()
        self.tags = []
        self.jsonld = []
        self.importmaps = []
        self.in_jsonld = False
        self.in_importmap = False
        self._buffer = []
        self.feed(path.read_text(encoding="utf-8"))

    def _flush(self):
        data = "".join(self._buffer).strip()
        self._buffer = []
        if not data:
            return
        if self.in_jsonld:
            self.jsonld.append(json.loads(data))
        elif self.in_importmap:
            self.importmaps.append(json.loads(data))

    def handle_starttag(self, tag, attributes):
        attrs = dict(attributes)
        self.tags.append((tag, attrs))
        if tag == "script":
            self._buffer = []
            self.in_jsonld = attrs.get("type") == "application/ld+json"
            self.in_importmap = attrs.get("type") == "importmap"

    def handle_endtag(self, tag):
        if tag == "script":
            self._flush()
            self.in_jsonld = False
            self.in_importmap = False

    def handle_data(self, data):
        if self.in_jsonld or self.in_importmap:
            self._buffer.append(data)

    def attr(self, tag, key, **match):
        return [attrs[key] for name, attrs in self.tags
                if name == tag and key in attrs and all(attrs.get(k) == v for k, v in match.items())]


def require(condition, reason):
    if not condition:
        raise SystemExit(reason)


def local_path(url, base, root):
    relative = unquote(urlsplit(url).path.removeprefix(urlsplit(base).path))
    target = root / relative
    return target / "index.html" if target.is_dir() else target


def is_dev_page(relative):
    return relative.startswith("dev/")


def check_import_map(page, page_path, root):
    mapping = {}
    for data in page.importmaps:
        imports = data.get("imports", {}) if isinstance(data, dict) else {}
        require(isinstance(imports, dict), f"Invalid import map: {page_path}")
        for specifier, target in imports.items():
            require(isinstance(target, str) and target, f"Invalid import map target: {page_path}: {specifier}")
            parts = urlsplit(target)
            require(not parts.scheme and not parts.netloc, f"Import map must stay local: {page_path}: {target}")
            require(not target.startswith("/"), f"Import map must be relative: {page_path}: {target}")
            resolved = (page_path.parent / unquote(parts.path)).resolve()
            require(resolved.is_relative_to(root) and resolved.is_file(),
                    f"Broken import map target: {page_path}: {target}")
            mapping[specifier] = resolved
    return mapping


def strip_js_comments(text):
    """Remove // and /* */ comments while preserving string literals."""
    out = []
    i = 0
    length = len(text)
    quote = None
    while i < length:
        char = text[i]
        if quote:
            out.append(char)
            if char == "\\" and i + 1 < length:
                out.append(text[i + 1])
                i += 2
                continue
            if char == quote:
                quote = None
            i += 1
            continue
        if char in "'\"`":
            quote = char
            out.append(char)
            i += 1
            continue
        if char == "/" and i + 1 < length and text[i + 1] == "/":
            end = text.find("\n", i + 2)
            i = length if end < 0 else end
            continue
        if char == "/" and i + 1 < length and text[i + 1] == "*":
            end = text.find("*/", i + 2)
            i = length if end < 0 else end + 2
            continue
        out.append(char)
        i += 1
    return "".join(out)


def check_js_resources(root, bare_imports):
    count = 0
    for path in sorted([*root.rglob("*.js"), *root.rglob("*.mjs")]):
        relative = path.relative_to(root).as_posix()
        text = strip_js_comments(path.read_text(encoding="utf-8"))
        specifiers = []
        for regex in (STATIC_IMPORT_RE, FROM_RE):
            specifiers += regex.findall(text)
        dynamic = [match[1] for match in DYNAMIC_IMPORT_RE.findall(text)]
        specifiers += dynamic
        for specifier in specifiers:
            count += 1
            parts = urlsplit(specifier)
            if parts.scheme or parts.netloc:
                raise SystemExit(f"External JS import is not allowed: {relative}: {specifier}")
            if specifier.startswith("/"):
                raise SystemExit(f"Root-absolute JS import breaks project subpath: {relative}: {specifier}")
            if specifier.startswith("."):
                target = (path.parent / unquote(parts.path)).resolve()
                require(target.is_relative_to(root) and target.is_file(),
                        f"Broken JS import: {relative}: {specifier}")
            else:
                bare = parts.path
                require(bare in bare_imports, f"Unresolved bare JS import: {relative}: {specifier}")
                target = bare_imports[bare]
                require(target.is_relative_to(root) and target.is_file(),
                        f"Broken bare JS import target: {relative}: {specifier}")
    return count


def check_css_resources(root):
    count = 0
    for path in sorted(root.rglob("*.css")):
        relative = path.relative_to(root).as_posix()
        text = CSS_COMMENT_RE.sub("", path.read_text(encoding="utf-8"))
        references = [match[1].strip() for match in CSS_URL_RE.findall(text)]
        references += CSS_IMPORT_RE.findall(text)
        for reference in references:
            if not reference or reference.startswith("data:") or reference.startswith("#"):
                continue
            count += 1
            parts = urlsplit(reference)
            if parts.scheme or parts.netloc:
                raise SystemExit(f"External CSS resource is not allowed: {relative}: {reference}")
            if reference.startswith("/"):
                raise SystemExit(f"Root-absolute CSS resource breaks project subpath: {relative}: {reference}")
            target = (path.parent / unquote(parts.path)).resolve()
            require(target.is_relative_to(root) and target.is_file(),
                    f"Broken CSS resource: {relative}: {reference}")
    return count


def check(root, allow_dev=False):
    root = Path(root).resolve()
    verification_file = root / GOOGLE_VERIFICATION_FILE
    require(verification_file.is_file(), "Missing Google Search Console verification file")
    require(verification_file.read_text(encoding="utf-8") == GOOGLE_VERIFICATION_CONTENT,
            "Invalid Google Search Console verification file")

    if not allow_dev:
        dev_files = [p.relative_to(root).as_posix() for p in root.rglob("*")
                     if p.is_file() and (p.relative_to(root).as_posix().startswith("dev/") or p.name in DEV_FILES)]
        require(not dev_files, f"Dev-only files must not be published: {', '.join(sorted(dev_files))}")

    pages = {file: Page(file) for file in root.rglob("*.html") if file != verification_file}
    page_import_maps = {file: check_import_map(page, file, root) for file, page in pages.items()}
    bare_imports = {}
    for mapping in page_import_maps.values():
        bare_imports.update(mapping)

    index = root / "index.html"
    production_pages = {file: page for file, page in pages.items()
                        if not is_dev_page(file.relative_to(root).as_posix())}
    base, = production_pages[index].attr("link", "href", rel="canonical")
    sitemap = ElementTree.parse(root / "sitemap.xml")
    namespace = {"s": "http://www.sitemaps.org/schemas/sitemap/0.9"}
    locs = [entry.text for entry in sitemap.findall("s:url/s:loc", namespace)]
    require(base in locs and len(locs) == len(set(locs)), "Missing root or duplicate sitemap URL")
    require(urlsplit(base).scheme == "https" and base.endswith("/"), f"Invalid canonical: {base}")
    for url in locs:
        require(url.startswith(base) and url.endswith("/"), f"Invalid sitemap URL: {url}")
        page = production_pages[local_path(url, base, root)]
        require(page.attr("link", "href", rel="canonical") == [url], f"Canonical mismatch: {url}")
        for key, value in [("name", "description"), ("property", "og:title"),
                           ("property", "og:description"), ("property", "og:image")]:
            entries = page.attr("meta", "content", **{key: value})
            require(len(entries) == 1 and entries[0].strip(), f"Missing or duplicate {value}: {url}")
        require(page.attr("meta", "content", property="og:url") == [url], f"Open Graph URL mismatch: {url}")
        require(all("noindex" not in item.lower() for item in page.attr("meta", "content", name="robots")),
                f"Indexing blocked: {url}")

    require(bool(production_pages[index].jsonld), "Missing root JSON-LD")
    graph = production_pages[index].jsonld[0]["@graph"]
    require({item["@type"] for item in graph} == {"WebSite", "Service"}, "Unexpected JSON-LD types")
    require(all(item["url"] == base for item in graph), "JSON-LD URL mismatch")
    service = next(item for item in graph if item["@type"] == "Service")
    require({item["name"] for item in service["areaServed"]} == {"село Балтым", "Верхняя Пышма"},
            "Incorrect JSON-LD service area")
    require("noindex" in production_pages[root / "404.html"].attr("meta", "content", name="robots"), "404 robots")

    for path, page in pages.items():
        relative = path.relative_to(root).as_posix()
        dev = is_dev_page(relative)
        url = urljoin(base, relative.removesuffix("index.html"))
        require(page.attr("html", "lang") == ["ru"], f"Missing lang: {relative}")
        tags = Counter(tag for tag, _ in page.tags)
        require(tags["h1"] == 1 and tags["title"] == 1, f"Missing or duplicate h1/title: {relative}")
        ids = [attrs["id"] for _, attrs in page.tags if "id" in attrs]
        require(len(ids) == len(set(ids)), f"Duplicate IDs: {relative}")
        if dev:
            require(all("noindex" in item.lower() for item in page.attr("meta", "content", name="robots")),
                    f"Dev page must be noindex: {relative}")
            require(not page.attr("link", "href", rel="canonical"), f"Dev page must not declare canonical: {relative}")
        references = []
        for tag, attrs in page.tags:
            if tag == "img":
                require(all(key in attrs for key in ("alt", "width", "height")), f"Image attributes: {relative}")
            references += [attrs[key] for key in ("href", "src") if key in attrs]
            if attrs.get("property") == "og:image":
                references.append(attrs["content"])
            for key in ("srcset", "imagesrcset"):
                references += [item.split()[0] for item in attrs.get(key, "").split(",") if item.strip()]
        for reference in references:
            if reference.startswith("tel:"):
                require(re.fullmatch(r"tel:\+[1-9]\d{6,14}", reference), f"Invalid telephone URL: {relative}")
            resolved = urljoin(url, reference)
            if not resolved.startswith(base):
                require(bool(urlsplit(reference).scheme), f"Link escapes base: {relative}: {reference}")
                continue
            target = local_path(resolved, base, root)
            require(target.is_relative_to(root) and target.is_file(), f"Broken link: {relative}: {reference}")
            fragment = unquote(urlsplit(resolved).fragment)
            if fragment and target in pages:
                require(any(attrs.get("id") == fragment for _, attrs in pages[target].tags),
                        f"Broken anchor: {relative}: {reference}")

    script_imports = check_js_resources(root, bare_imports)
    css_resources = check_css_resources(root)
    print(f"OK: {len(pages)} HTML pages, {len(locs)} sitemap URLs, {script_imports} JS imports, "
          f"{css_resources} CSS resources, local links and JSON-LD")


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("root", type=Path)
    parser.add_argument("--allow-dev", action="store_true", help="allow dev-only Scene Lab pages")
    args = parser.parse_args(argv)
    check(args.root, allow_dev=args.allow_dev)


if __name__ == "__main__":
    main()
