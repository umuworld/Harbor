#!/usr/bin/env python3
"""Bundle Harbor's local frontend modules into static/app.js (no CDN required)."""
from pathlib import Path

STATIC_DIR = Path(__file__).resolve().parents[1] / "static"
PARTS = [
    "vendor/markdown-it.min.js",
    "report-renderer.js",
    "symbol-catalog.js",
    "symbol-search.js",
    "rag-workspace.js",
    "chat-drawer.js",
    "app-main.js",
]


def main():
    output = "\n;\n".join((STATIC_DIR / part).read_text(encoding="utf-8") for part in PARTS)
    (STATIC_DIR / "app.js").write_text(output, encoding="utf-8")
    print(f"Bundled {len(PARTS)} modules into {STATIC_DIR / 'app.js'}")


if __name__ == "__main__":
    main()
