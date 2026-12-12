#!/usr/bin/env python3
"""下載段考題庫附圖並轉成灰階 WebP（apps/web/public/oleqs-img/<key>.webp）。

需求：Pillow；環境變數或 repo 根目錄 .env.local 的 OLEQS_SITE_CODE（選題網站通行碼，勿提交）。
清單來自 build-bank.mjs 產生的 needed.json；已下載的檔案會略過，可重複執行。
完成後寫出 sizes.json（key → [寬, 高]），再重跑 build-bank.mjs 讓題目帶入附圖。
"""
import hashlib
import io
import json
import os
import sys
import time
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
IMG = ROOT / "apps/web/public/oleqs-img"
SITE = os.environ.get("OLEQS_SITE_URL", "https://ole-qs.vercel.app")
MAX_W = 900


def site_code() -> str:
    code = os.environ.get("OLEQS_SITE_CODE")
    env = ROOT / ".env.local"
    if not code and env.is_file():
        for line in env.read_text(encoding="utf-8").splitlines():
            if line.strip().startswith("OLEQS_SITE_CODE="):
                code = line.split("=", 1)[1].strip().strip("'\"")
    if not code:
        sys.exit("需要 OLEQS_SITE_CODE（環境變數或 .env.local）")
    return code


def key_of(file: str) -> str:
    return hashlib.sha1(file.replace("\\", "/").lstrip("/").encode("utf-8")).hexdigest()[:16]


def main() -> None:
    needed = json.loads((IMG / "needed.json").read_text(encoding="utf-8"))
    sizes_path = IMG / "sizes.json"
    sizes = json.loads(sizes_path.read_text(encoding="utf-8")) if sizes_path.is_file() else {}
    token = hashlib.sha256(site_code().encode("utf-8")).hexdigest()
    for f in needed:  # 已轉檔但尚未記錄尺寸（中斷續跑）
        p = IMG / f"{key_of(f)}.webp"
        if key_of(f) not in sizes and p.is_file():
            try:
                with Image.open(p) as im:
                    sizes[key_of(f)] = [im.width, im.height]
            except OSError:
                p.unlink()
    todo = [f for f in needed if key_of(f) not in sizes or not (IMG / f"{key_of(f)}.webp").is_file()]
    print(f"needed {len(needed)}, todo {len(todo)}", flush=True)
    failed = []

    def work(file: str):
        url = f"{SITE.rstrip('/')}/api/assets/" + urllib.parse.quote(file.replace("\\", "/").lstrip("/"))
        req = urllib.request.Request(url, headers={"Cookie": f"oleqs_access={token}"})
        for attempt in range(4):
            try:
                with urllib.request.urlopen(req, timeout=60) as r:
                    data = r.read()
                break
            except Exception as e:  # noqa: BLE001
                if attempt == 3 or getattr(e, "code", 0) == 404:
                    return file, None
                time.sleep(2 ** attempt)
        im = Image.open(io.BytesIO(data))
        if im.mode in ("RGBA", "LA", "P"):
            bg = Image.new("RGBA", im.size, "white")
            bg.alpha_composite(im.convert("RGBA"))
            im = bg
        im = im.convert("L")
        if im.width > MAX_W:
            im = im.resize((MAX_W, round(im.height * MAX_W / im.width)), Image.LANCZOS)
        im.save(IMG / f"{key_of(file)}.webp", "WEBP", quality=75, method=4)
        return file, [im.width, im.height]

    done = 0
    with ThreadPoolExecutor(max_workers=24) as pool:
        for file, size in pool.map(work, todo):
            done += 1
            if size:
                sizes[key_of(file)] = size
            else:
                failed.append(file)
            if done % 500 == 0:
                sizes_path.write_text(json.dumps(sizes), encoding="utf-8")
                print(f"{done}/{len(todo)} failed {len(failed)}", flush=True)
    sizes_path.write_text(json.dumps(sizes), encoding="utf-8")
    print(f"done {done}, failed {len(failed)}", flush=True)
    if failed:
        (IMG / "failed.json").write_text(json.dumps(failed, ensure_ascii=False), encoding="utf-8")


if __name__ == "__main__":
    main()
