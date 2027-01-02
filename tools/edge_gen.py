#!/usr/bin/env python3
"""Tải clip MP3 cho Mầm qua edge-tts (giọng neural Microsoft, kênh Edge miễn phí, không cần khoá).

Nhận danh sách job từ tools/gen-edge-clips.mjs: JSON [{key, voice, text, file}].
Bỏ qua clip đã có; thử lại tối đa 8 lần; thoát mã 1 nếu còn clip lỗi.
"""

import asyncio
import json
import os
import sys

import edge_tts

CONCURRENCY = 4
MIN_BYTES = 500
MAX_TRIES = 8


async def synth(job, sem, state, force):
    path = job["file"]
    if not force and os.path.exists(path) and os.path.getsize(path) >= MIN_BYTES:
        state["skip"] += 1
        return
    os.makedirs(os.path.dirname(path), exist_ok=True)
    tmp = f"{path}.{os.getpid()}.part"
    err = None
    for attempt in range(1, MAX_TRIES + 1):
        try:
            async with sem:
                await edge_tts.Communicate(job["text"], job["voice"]).save(tmp)
            size = os.path.getsize(tmp) if os.path.exists(tmp) else 0
            if size < MIN_BYTES:
                raise RuntimeError(f"clip rỗng ({size} byte)")
            os.replace(tmp, path)
            state["done"] += 1
            state["bytes"] += size
            if state["done"] % 25 == 0:
                print(f"... {state['done']}/{state['todo']} clip mới ({state['skip']} có sẵn)", flush=True)
            return
        except Exception as e:  # noqa: BLE001
            err = e
            try:
                if os.path.exists(tmp):
                    os.remove(tmp)
            except OSError:
                pass
            await asyncio.sleep(0.4 * attempt)
    state["failed"].append({"key": job["key"], "error": str(err)[:200]})


async def main():
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    force = "--force" in sys.argv[1:]
    if not args:
        print("Dùng: edge_gen.py <jobs.json> [--force]", file=sys.stderr)
        sys.exit(2)
    with open(args[0], encoding="utf-8") as f:
        jobs = json.load(f)
    state = {"done": 0, "skip": 0, "bytes": 0, "failed": [], "todo": len(jobs)}
    sem = asyncio.Semaphore(CONCURRENCY)
    await asyncio.gather(*(synth(job, sem, state, force) for job in jobs))
    print(
        f"Xong: {state['done']} clip mới, {state['skip']} clip có sẵn, "
        f"{len(state['failed'])} lỗi, {state['bytes'] / 1048576:.2f} MB mới tải.",
        flush=True,
    )
    for f in state["failed"][:20]:
        print(f"  LỖI {f['key']}: {f['error']}", flush=True)
    sys.exit(1 if state["failed"] else 0)


if __name__ == "__main__":
    asyncio.run(main())
