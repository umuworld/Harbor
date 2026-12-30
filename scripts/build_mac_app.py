#!/usr/bin/env python3
"""Build, install, or update Harbor.app (native macOS AppKit + WKWebView shell).

Usage:
  # Fresh install from a prepared local .venv into /Applications/Harbor.app:
  .venv/bin/python scripts/build_mac_app.py --install

  # Update an existing /Applications/Harbor.app binary and source files:
  python3 scripts/build_mac_app.py --update
"""
import argparse
import hashlib
import json
import os
import plistlib
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[1]
APP_VERSION = "0.7.0"
APP_BUILD = "8"

RUNTIME_FILES = [
    "app.py",
    "briefing_data.py",
    "chat_bridge.py",
    "cn_market.py",
    "keychain_store.py",
    "live_feed.py",
    "market_data.py",
    "rag_chat.py",
    "rag_store.py",
    "symbols.py",
    "ta_bridge.py",
    "ta_okx_data.py",
    "ta_symbol_data.py",
    "ta_worker.py",
    "UPSTREAM.md",
    "requirements-lock.txt",
    "macos/HarborApp.swift",
    "static/index.html",
    "static/style.css",
    "static/report.css",
    "static/chart.js",
    "static/report-renderer.js",
    "static/symbol-catalog.js",
    "static/symbol-search.js",
    "static/rag-workspace.js",
    "static/chat-drawer.js",
    "static/app-main.js",
    "static/app.js",
]

COPY_EXCLUDE = {
    ".git",
    ".DS_Store",
    ".pytest_cache",
    "__pycache__",
    "data",
    "build",
    "dist",
    "swift-module-cache",
}


def compile_native_shell(swift_src: Path, output_bin: Path, module_cache: Path):
    module_cache.mkdir(parents=True, exist_ok=True)
    staged = output_bin.with_name(output_bin.name + ".new")
    subprocess.run(
        [
            "/usr/bin/swiftc",
            "-O",
            "-framework", "AppKit",
            "-framework", "WebKit",
            "-framework", "Foundation",
            "-module-cache-path", str(module_cache),
            str(swift_src),
            "-o", str(staged),
        ],
        check=True,
    )
    staged.chmod(0o755)
    staged.replace(output_bin)


def write_info_plist(plist_path: Path):
    info = {
        "CFBundleName": "Harbor",
        "CFBundleDisplayName": "Harbor",
        "CFBundleIdentifier": "local.harbor.trader",
        "CFBundleExecutable": "Harbor",
        "CFBundlePackageType": "APPL",
        "CFBundleShortVersionString": APP_VERSION,
        "CFBundleVersion": APP_BUILD,
        "LSApplicationCategoryType": "public.app-category.finance",
        "LSUIElement": False,
        "LSMultipleInstancesProhibited": True,
        "NSHighResolutionCapable": True,
        "NSPrincipalClass": "NSApplication",
        "NSAppTransportSecurity": {"NSAllowsLocalNetworking": True},
        "CFBundleIconFile": "Harbor.icns",
    }
    staged = plist_path.with_name(plist_path.name + ".new")
    with staged.open("wb") as f:
        plistlib.dump(info, f)
    staged.replace(plist_path)


def generate_icon(icns_path: Path):
    """Generate Harbor.icns using macOS AppKit + iconutil (no third-party Python libs required)."""
    with tempfile.TemporaryDirectory(prefix="harbor-icon-") as tmp:
        tmp_dir = Path(tmp)
        iconset = tmp_dir / "Harbor.iconset"
        iconset.mkdir()
        base_png = tmp_dir / "icon_1024.png"
        swift_render = f"""
import AppKit
let size = NSSize(width: 1024, height: 1024)
let rep = NSBitmapImageRep(
    bitmapDataPlanes: nil, pixelsWide: 1024, pixelsHigh: 1024,
    bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false,
    colorSpaceName: .calibratedRGB, bytesPerRow: 0, bitsPerPixel: 0
)!
NSGraphicsContext.saveGraphicsState()
NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep)
let rect = NSRect(x: 80, y: 80, width: 864, height: 864)
let bg = NSColor(srgbRed: 23.0/255.0, green: 127.0/255.0, blue: 112.0/255.0, alpha: 1.0)
bg.setFill()
NSBezierPath(roundedRect: rect, xRadius: 200, yRadius: 200).fill()
let font = NSFont(name: "Georgia-Bold", size: 700) ?? NSFont.boldSystemFont(ofSize: 700)
let attrs: [NSAttributedString.Key: Any] = [.font: font, .foregroundColor: NSColor.white]
let text = NSAttributedString(string: "h", attributes: attrs)
let textSize = text.size()
text.draw(at: NSPoint(x: (1024 - textSize.width) / 2, y: (1024 - textSize.height) / 2 + 24))
NSGraphicsContext.restoreGraphicsState()
try! rep.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: "{base_png}"))
"""
        script_file = tmp_dir / "render_icon.swift"
        script_file.write_text(swift_render, encoding="utf-8")
        subprocess.run(["/usr/bin/swift", str(script_file)], check=True)
        for px in (16, 32, 128, 256, 512):
            subprocess.run(
                ["/usr/bin/sips", "-z", str(px), str(px), str(base_png), "--out", str(iconset / f"icon_{px}x{px}.png")],
                check=True,
                stdout=subprocess.DEVNULL,
            )
            px2 = px * 2
            subprocess.run(
                ["/usr/bin/sips", "-z", str(px2), str(px2), str(base_png), "--out", str(iconset / f"icon_{px}x{px}@2x.png")],
                check=True,
                stdout=subprocess.DEVNULL,
            )
        subprocess.run(["/usr/bin/iconutil", "-c", "icns", str(iconset), "-o", str(icns_path)], check=True)


def rebase_venv(venv_dir: Path, old_root: Path, new_root: Path, old_base_python: Path, new_base_python: Path):
    """Rewrite absolute paths inside a relocated .venv so it runs cleanly inside Harbor.app."""
    py_link = venv_dir / "bin/python"
    if py_link.exists() or py_link.is_symlink():
        py_link.unlink()
    py_link.symlink_to("../../../python/bin/python3")

    pyvenv_cfg = venv_dir / "pyvenv.cfg"
    if pyvenv_cfg.is_file():
        pyvenv_cfg.write_text(
            pyvenv_cfg.read_text(encoding="utf-8").replace(str(old_base_python / "bin"), str(new_base_python / "bin")),
            encoding="utf-8",
        )

    old_str, new_str = str(old_root), str(new_root)
    old_uri, new_uri = old_root.as_uri(), new_root.as_uri()
    for path in venv_dir.rglob("*"):
        if path.is_symlink() or not path.is_file():
            continue
        if path.suffix in (".pyc", ".so", ".dylib", ".whl", ".png", ".ttf"):
            continue
        try:
            text = path.read_text(encoding="utf-8")
        except (UnicodeDecodeError, OSError):
            continue
        updated = text.replace(old_str, new_str).replace(old_uri, new_uri)
        if updated != text:
            path.write_text(updated, encoding="utf-8")


def codesign_and_register(bundle: Path):
    subprocess.run(["/usr/bin/codesign", "--force", "--deep", "--sign", "-", str(bundle)], check=True)
    subprocess.run(["/usr/bin/codesign", "--verify", "--deep", "--strict", str(bundle)], check=True)
    lsregister = "/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister"
    if Path(lsregister).is_file():
        subprocess.run([lsregister, "-f", str(bundle)], check=False)
    subprocess.run(["/usr/bin/mdimport", str(bundle)], check=False)


def install_fresh(bundle: Path, module_cache: Path):
    venv_src = REPO_ROOT / ".venv"
    if not (venv_src / "bin/python").exists():
        raise SystemExit("Missing .venv in repository root. Run `安装 TradingAgents.command` first.")
    if bundle.exists():
        raise SystemExit(f"Bundle already exists: {bundle}. Use --update or remove it first.")

    resources = bundle / "Contents/Resources"
    target = resources / "HarborTrader"
    runtime = resources / "python"
    macos_dir = bundle / "Contents/MacOS"
    macos_dir.mkdir(parents=True)

    def ignore_fn(_dir, names):
        return [n for n in names if n in COPY_EXCLUDE or n.endswith(".pyc")]

    print(f"Copying HarborTrader into {target} ...")
    shutil.copytree(REPO_ROOT, target, symlinks=True, ignore=ignore_fn)

    base_runtime = Path(sys.base_prefix).resolve()
    print(f"Bundling Python runtime from {base_runtime} ...")
    shutil.copytree(base_runtime, runtime, symlinks=True, ignore=shutil.ignore_patterns("__pycache__", ".DS_Store"))
    for current_dir, directories, files in os.walk(runtime):
        for name in directories + files:
            link = Path(current_dir) / name
            if link.is_symlink():
                original = Path(os.readlink(link))
                if original.is_absolute() and original.is_relative_to(base_runtime):
                    destination = runtime / original.relative_to(base_runtime)
                    link.unlink()
                    link.symlink_to(os.path.relpath(destination, link.parent))

    rebase_venv(target / ".venv", REPO_ROOT, target, base_runtime, runtime)
    compile_native_shell(REPO_ROOT / "macos/HarborApp.swift", macos_dir / "Harbor", module_cache)
    write_info_plist(bundle / "Contents/Info.plist")
    generate_icon(resources / "Harbor.icns")
    codesign_and_register(bundle)
    print(f"Installed native macOS app: {bundle}")


def update_existing(bundle: Path, module_cache: Path):
    target = bundle / "Contents/Resources/HarborTrader"
    launcher = bundle / "Contents/MacOS/Harbor"
    if not (target / "app.py").is_file():
        raise SystemExit(f"Existing Harbor.app not found at {bundle}. Use --install instead.")

    compile_native_shell(REPO_ROOT / "macos/HarborApp.swift", launcher, module_cache)
    write_info_plist(bundle / "Contents/Info.plist")
    for rel in RUNTIME_FILES:
        src, dst = REPO_ROOT / rel, target / rel
        if not src.is_file():
            raise SystemExit(f"Missing source file: {src}")
        dst.parent.mkdir(parents=True, exist_ok=True)
        staged = dst.with_name(dst.name + ".update")
        shutil.copy2(src, staged)
        staged.replace(dst)
        assert hashlib.sha256(src.read_bytes()).digest() == hashlib.sha256(dst.read_bytes()).digest()

    codesign_and_register(bundle)
    print(f"Updated {bundle} ({len(RUNTIME_FILES)} files + native binary).")


def main():
    if sys.platform != "darwin":
        raise SystemExit("build_mac_app.py requires macOS.")
    parser = argparse.ArgumentParser(description="Build or update Harbor.app on macOS.")
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--install", action="store_true", help="Create a fresh Harbor.app bundle")
    mode.add_argument("--update", action="store_true", help="Rebuild binary and sync source files into existing Harbor.app")
    parser.add_argument("--dest", default="/Applications/Harbor.app", help="Target .app path (default: /Applications/Harbor.app)")
    args = parser.parse_args()

    bundle = Path(args.dest).expanduser()
    module_cache = Path(tempfile.gettempdir()) / "harbor-swift-module-cache"
    if args.install:
        install_fresh(bundle, module_cache)
    else:
        update_existing(bundle, module_cache)


if __name__ == "__main__":
    main()
