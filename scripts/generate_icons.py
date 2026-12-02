#!/usr/bin/env python3
"""Generate Silicon app icons (.ico, .png, and web .svg) from notebook-app/silicon.svg.

Outputs:
  - resources/icon.ico
  - resources/icon.png
  - resources/silicon.svg
  - src/renderer/public/silicon.svg
"""

from __future__ import annotations

import argparse
import base64
import json
import os
import re
import shutil
import struct
import subprocess
import sys
import tempfile
from pathlib import Path

ICO_SIZES = [16, 24, 32, 48, 64, 128, 256]
PNG_SIZE = 512


def find_project_root() -> Path:
    return Path(__file__).resolve().parent.parent


def find_electron_bin(root: Path) -> Path | None:
    candidates = [
        root / "node_modules" / ".bin" / ("electron.cmd" if os.name == "nt" else "electron"),
        root / "node_modules" / "electron" / "dist" / ("electron.exe" if os.name == "nt" else "electron"),
    ]
    for path in candidates:
        if path.is_file():
            return path
    found = shutil.which("electron")
    return Path(found) if found else None


def build_ico(entries: list[tuple[int, bytes]]) -> bytes:
    """Pack PNG-encoded icon frames into a standard multi-resolution .ico file."""
    header = struct.pack("<HHH", 0, 1, len(entries))
    offset = 6 + 16 * len(entries)
    directory = []
    blobs = []

    for size, png_bytes in entries:
        dim = 0 if size >= 256 else size
        directory.append(
            struct.pack("<BBBBHHII", dim, dim, 0, 0, 1, 32, len(png_bytes), offset)
        )
        blobs.append(png_bytes)
        offset += len(png_bytes)

    return header + b"".join(directory) + b"".join(blobs)


def build_clean_web_svg(svg_text: str, view_box: str | None = None) -> str:
    """Produce a clean standalone SVG for browser/renderer favicon usage."""
    cleaned = re.sub(r"<\?xml[^>]*\?>\s*", "", svg_text)
    cleaned = re.sub(r"<!DOCTYPE[^>]*>\s*", "", cleaned)
    cleaned = re.sub(r"<!--.*?-->\s*", "", cleaned, flags=re.DOTALL)
    cleaned = re.sub(r'\s+xmlns:(?:krita|sodipodi)="[^"]*"', "", cleaned)
    cleaned = re.sub(r'\s+sodipodi:nodetypes="[^"]*"', "", cleaned)
    cleaned = re.sub(r'\bwidth="[^"]*"', 'width="192"', cleaned, count=1)
    cleaned = re.sub(r'\bheight="[^"]*"', 'height="192"', cleaned, count=1)
    if view_box:
        if re.search(r'\bviewBox="[^"]*"', cleaned):
            cleaned = re.sub(r'\bviewBox="[^"]*"', f'viewBox="{view_box}"', cleaned, count=1)
        else:
            cleaned = cleaned.replace("<svg", f'<svg viewBox="{view_box}"', 1)
    return '<?xml version="1.0" encoding="UTF-8"?>\n' + cleaned.strip() + "\n"


RENDER_HTML = r"""<!doctype html>
<html>
<head><meta charset="utf-8"></head>
<body>
<script>
window.renderIcons = async function ({ svgText, sizes, autoCrop }) {
  const parser = new DOMParser();
  const doc = parser.parseFromString(svgText, 'image/svg+xml');
  const svg = doc.documentElement;
  if (!svg || svg.nodeName.toLowerCase() !== 'svg') {
    throw new Error('Input bukan dokumen SVG yang valid.');
  }

  let resolvedViewBox = svg.getAttribute('viewBox') || '';
  if (autoCrop) {
    const measureSvg = svg.cloneNode(true);
    measureSvg.style.position = 'absolute';
    measureSvg.style.left = '-9999px';
    document.body.appendChild(measureSvg);
    const bbox = measureSvg.getBBox();
    measureSvg.remove();

    const vbParts = resolvedViewBox.trim().split(/[\s,]+/).map(Number);
    const vbW = vbParts.length === 4 && vbParts[2] > 0 ? vbParts[2] : bbox.width;
    const vbH = vbParts.length === 4 && vbParts[3] > 0 ? vbParts[3] : bbox.height;
    const fillRatio = Math.max(bbox.width / vbW, bbox.height / vbH);
    if (bbox.width > 0 && bbox.height > 0 && fillRatio < 0.78) {
      const side = Math.max(bbox.width, bbox.height) * 1.22;
      const cx = bbox.x + bbox.width / 2;
      const cy = bbox.y + bbox.height / 2;
      const vx = Math.round((cx - side / 2) * 100) / 100;
      const vy = Math.round((cy - side / 2) * 100) / 100;
      const vs = Math.round(side * 100) / 100;
      resolvedViewBox = `${vx} ${vy} ${vs} ${vs}`;
      svg.setAttribute('viewBox', resolvedViewBox);
    }
  }
  svg.setAttribute('width', '512');
  svg.setAttribute('height', '512');

  const serialized = new XMLSerializer().serializeToString(svg);
  const img = new Image();
  img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(serialized);
  await new Promise((resolve, reject) => {
    img.onload = resolve;
    img.onerror = () => reject(new Error('Gagal memuat SVG ke HTML5 Image.'));
  });
  if (typeof img.decode === 'function') {
    await img.decode();
  }

  const pngs = {};
  for (const size of sizes) {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, size, size);
    ctx.drawImage(img, 0, 0, size, size);
    pngs[size] = canvas.toDataURL('image/png').replace(/^data:image\/png;base64,/, '');
  }
  return { pngs, viewBox: resolvedViewBox };
};
</script>
</body>
</html>
"""

RENDER_CJS = r"""
const { app, BrowserWindow } = require('electron');
const fs = require('fs');

const cfg = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));

app.whenReady().then(async () => {
  const win = new BrowserWindow({
    show: false,
    width: 600,
    height: 600,
    webPreferences: { offscreen: true, contextIsolation: false, nodeIntegration: false }
  });

  await win.loadFile(cfg.htmlPath);
  const result = await win.webContents.executeJavaScript(
    'window.renderIcons(' + JSON.stringify({
      svgText: cfg.svgText,
      sizes: cfg.sizes,
      autoCrop: cfg.autoCrop
    }) + ')'
  );

  fs.writeFileSync(cfg.outFile, JSON.stringify(result), 'utf8');
  app.quit();
}).catch((err) => {
  console.error(err);
  process.exit(1);
});
"""


def render_with_electron(
    electron_bin: Path, svg_text: str, sizes: list[int], auto_crop: bool = True
) -> tuple[dict[int, bytes], str | None]:
    with tempfile.TemporaryDirectory(prefix="silicon-icons-") as tmp_dir:
        tmp_path = Path(tmp_dir)
        html_path = tmp_path / "render.html"
        script_path = tmp_path / "render.cjs"
        cfg_path = tmp_path / "config.json"
        out_json = tmp_path / "out.json"

        html_path.write_text(RENDER_HTML, encoding="utf-8")
        script_path.write_text(RENDER_CJS, encoding="utf-8")
        cfg_path.write_text(
            json.dumps(
                {
                    "htmlPath": str(html_path),
                    "svgText": svg_text,
                    "sizes": sizes,
                    "autoCrop": auto_crop,
                    "outFile": str(out_json),
                }
            ),
            encoding="utf-8",
        )

        proc = subprocess.run(
            [str(electron_bin), str(script_path), str(cfg_path)],
            capture_output=True,
            text=True,
            timeout=60,
            check=False,
            shell=(os.name == "nt" and electron_bin.suffix.lower() == ".cmd"),
        )
        if proc.returncode != 0 or not out_json.is_file():
            raise RuntimeError(
                f"Electron gagal merender SVG (exit {proc.returncode}): {proc.stderr.strip()}"
            )

        payload = json.loads(out_json.read_text(encoding="utf-8"))
        png_map = {
            int(k): base64.b64decode(v) for k, v in payload["pngs"].items()
        }
        return png_map, payload.get("viewBox") or None


def render_with_cairosvg(svg_text: str, sizes: list[int]) -> dict[int, bytes]:
    import cairosvg  # type: ignore

    svg_bytes = svg_text.encode("utf-8")
    return {
        size: cairosvg.svg2png(bytestring=svg_bytes, output_width=size, output_height=size)
        for size in sizes
    }


def render_with_resvg(svg_text: str, sizes: list[int]) -> dict[int, bytes]:
    import resvg_py  # type: ignore

    return {
        size: resvg_py.svg_to_bytes(svg_string=svg_text, width=size, height=size)
        for size in sizes
    }


def generate_icons(
    source_svg: Path,
    root: Path,
    backend: str = "auto",
    auto_crop: bool = True,
) -> list[Path]:
    if not source_svg.is_file():
        raise FileNotFoundError(f"File SVG sumber tidak ditemukan: {source_svg}")

    svg_text = source_svg.read_text(encoding="utf-8")
    all_sizes = sorted({*ICO_SIZES, PNG_SIZE})

    electron_bin = find_electron_bin(root)
    png_map: dict[int, bytes] | None = None
    cropped_view_box: str | None = None

    if backend == "electron" or (backend == "auto" and electron_bin is not None):
        if electron_bin is None:
            raise RuntimeError("Electron tidak ditemukan di node_modules atau PATH.")
        png_map, cropped_view_box = render_with_electron(
            electron_bin, svg_text, all_sizes, auto_crop=auto_crop
        )
    elif backend == "resvg":
        png_map = render_with_resvg(svg_text, all_sizes)
    elif backend == "cairosvg":
        png_map = render_with_cairosvg(svg_text, all_sizes)
    else:
        for loader in (render_with_resvg, render_with_cairosvg):
            try:
                png_map = loader(svg_text, all_sizes)
                break
            except ImportError:
                continue

    if png_map is None:
        raise RuntimeError(
            "Tidak ada renderer SVG yang tersedia. Pastikan dependensi npm terpasang "
            "(npm install) atau install paket Python 'resvg-py' / 'cairosvg'."
        )

    resources_dir = root / "resources"
    public_dir = root / "src" / "renderer" / "public"
    resources_dir.mkdir(parents=True, exist_ok=True)
    public_dir.mkdir(parents=True, exist_ok=True)

    out_resources_svg = resources_dir / "silicon.svg"
    out_public_svg = public_dir / "silicon.svg"
    out_png = resources_dir / "icon.png"
    out_ico = resources_dir / "icon.ico"

    shutil.copyfile(source_svg, out_resources_svg)
    out_public_svg.write_text(
        build_clean_web_svg(svg_text, cropped_view_box), encoding="utf-8"
    )
    out_png.write_bytes(png_map[PNG_SIZE])
    out_ico.write_bytes(build_ico([(s, png_map[s]) for s in ICO_SIZES]))

    return [out_ico, out_png, out_resources_svg, out_public_svg]


def main() -> int:
    root = find_project_root()
    parser = argparse.ArgumentParser(
        description="Konversi SVG Silicon ke .ico, .png, dan aset .svg pada direktori proyek."
    )
    parser.add_argument(
        "source",
        nargs="?",
        default=str(root / "notebook-app" / "silicon.svg"),
        help="Path file SVG sumber (default: notebook-app/silicon.svg)",
    )
    parser.add_argument(
        "--backend",
        choices=["auto", "electron", "resvg", "cairosvg"],
        default="auto",
        help="Renderer SVG yang digunakan (default: auto)",
    )
    parser.add_argument(
        "--no-crop",
        action="store_true",
        help="Jangan rapikan margin viewBox SVG secara otomatis",
    )
    args = parser.parse_args()

    outputs = generate_icons(
        source_svg=Path(args.source).resolve(),
        root=root,
        backend=args.backend,
        auto_crop=not args.no_crop,
    )
    print("Berhasil membuat aset ikon Silicon:")
    for path in outputs:
        rel = path.relative_to(root)
        print(f"  - {rel} ({path.stat().st_size:,} bytes)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
