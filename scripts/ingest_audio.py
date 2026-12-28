"""Turns recordings into the app's audio clips and updates audio/manifest.json.

  python3 -I scripts/ingest_audio.py --zip hebrew-recordings-batch1-....zip
      Recorder export. Omer heard each take when he recorded it, so these are 'approved'.
  python3 -I scripts/ingest_audio.py --dir path/to/clips --status unchecked
      Clips cut from a long file; 'unchecked' until Omer listens to them.

Each clip: trim silence at both ends, level to a common loudness, short fades, mono MP3.
The text hash ties a clip to the exact pointed text it was recorded for: if the script
text changes later, the app stops using the clip until it is recorded again.
"""
import argparse, hashlib, json, math, re, struct, subprocess, sys, tempfile, zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
AUDIO = ROOT / "audio"
MANIFEST = AUDIO / "manifest.json"
SCRIPTS = [ROOT / "content/script" / n for n in ("batch1.json", "story1.json", "batch2.json", "story2.json", "batch3.json", "story3.json", "batch4.json", "story4.json")]


def text_hash(text: str) -> str:
    """FNV-1a over UTF-16 code units, same as app/recordlogic.js textHash."""
    h = 0x811C9DC5
    units = text.encode("utf-16-le")
    for i in range(0, len(units), 2):
        h ^= units[i] | (units[i + 1] << 8)
        h = (h * 0x01000193) & 0xFFFFFFFF
    return f"{h:08x}"


def run(cmd):
    return subprocess.run(cmd, capture_output=True, text=True, check=False)


def mean_volume(path):
    out = run(["ffmpeg", "-nostdin", "-hide_banner", "-i", str(path), "-af", "volumedetect", "-f", "null", "-"]).stderr
    m = re.search(r"mean_volume: (-?[\d.]+) dB", out)
    return float(m.group(1)) if m else None


def speech_bounds(path, frame=0.02):
    """Start and end (seconds) of speech, from a loudness envelope adapted to each clip's noise floor."""
    raw = run_bytes(["ffmpeg", "-nostdin", "-loglevel", "error", "-i", str(path), "-ac", "1", "-ar", "16000", "-f", "s16le", "-"])
    n = len(raw) // 2
    samples = struct.unpack("<%dh" % n, raw)
    w = int(16000 * frame)
    db = []
    for i in range(0, n, w):
        seg = samples[i:i + w]
        r = math.sqrt(sum(x * x for x in seg) / max(1, len(seg))) / 32768
        db.append(20 * math.log10(r) if r > 0 else -120)
    if not db:
        return 0.0, 0.0
    noise = sorted(db)[len(db) // 10]
    thresh = max(noise + 12, max(db) - 35)
    loud = [v > thresh for v in db]
    runs, i = [], 0  # keep runs of at least 60 ms, so clicks and taps are ignored
    while i < len(loud):
        if loud[i]:
            j = i
            while j < len(loud) and loud[j]:
                j += 1
            if (j - i) * frame >= 0.06:
                runs.append((i, j))
            i = j
        else:
            i += 1
    # drop isolated short blips at either end (a tap on the screen, a click)
    while len(runs) > 1 and (runs[0][1] - runs[0][0]) * frame < 0.15 and (runs[1][0] - runs[0][1]) * frame > 0.4:
        runs.pop(0)
    while len(runs) > 1 and (runs[-1][1] - runs[-1][0]) * frame < 0.15 and (runs[-1][0] - runs[-2][1]) * frame > 0.4:
        runs.pop()
    if not runs:
        return 0.0, len(db) * frame
    start = max(0.0, runs[0][0] * frame - 0.08)
    end = min(len(db) * frame, runs[-1][1] * frame + 0.2)
    return start, end


def run_bytes(cmd):
    return subprocess.run(cmd, capture_output=True, check=False).stdout


def process(src: Path, dst: Path):
    with tempfile.TemporaryDirectory() as tmp:
        wav = Path(tmp) / "w.wav"
        r = run(["ffmpeg", "-nostdin", "-hide_banner", "-loglevel", "error", "-y", "-i", str(src),
                 "-af", "highpass=f=70", "-ac", "1", "-ar", "44100", str(wav)])
        if r.returncode:
            raise RuntimeError(r.stderr)
        start, end = speech_bounds(wav)
        trimmed = Path(tmp) / "t.wav"
        run(["ffmpeg", "-nostdin", "-hide_banner", "-loglevel", "error", "-y", "-ss", f"{start:.3f}", "-to", f"{end:.3f}",
             "-i", str(wav), str(trimmed)])
        mv = mean_volume(trimmed)
        gain = 0.0 if mv is None else max(-12.0, min(18.0, -20.0 - mv))
        dur = end - start
        fade_out = max(0.0, dur - 0.08)
        af = f"volume={gain:.2f}dB,alimiter=limit=0.89:level=false,afade=t=in:d=0.015,afade=t=out:st={fade_out:.3f}:d=0.08"
        r = run(["ffmpeg", "-nostdin", "-hide_banner", "-loglevel", "error", "-y", "-i", str(trimmed), "-af", af,
                 "-c:a", "libmp3lame", "-b:a", "64k", str(dst)])
        if r.returncode:
            raise RuntimeError(r.stderr)
        return int(dur * 1000)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--zip")
    ap.add_argument("--dir")
    ap.add_argument("--status", default=None)
    a = ap.parse_args()

    lines = {}
    for path in SCRIPTS:
        sc = json.loads(path.read_text(encoding="utf-8"))
        for f in sc["files"]:
            for l in f["lines"]:
                lines[l["id"]] = {**l, "free": bool(sc.get("free") or f.get("free") or l.get("free"))}
    AUDIO.mkdir(exist_ok=True)
    manifest = json.loads(MANIFEST.read_text(encoding="utf-8")) if MANIFEST.exists() else {"version": 1, "clips": {}}

    with tempfile.TemporaryDirectory() as tmp:
        sources, recorded_text = {}, {}
        if a.zip:
            status = a.status or "approved"
            with zipfile.ZipFile(a.zip) as z:
                meta = json.loads(z.read("manifest.json"))
                for c in meta["clips"]:
                    name = Path(c["file"]).name
                    if not re.fullmatch(r"[A-Z]\d{1,3}(-\d{1,2})?\.(webm|ogg|m4a|wav|audio)", name):
                        print("skipping unexpected file", name, file=sys.stderr)
                        continue
                    out = Path(tmp) / name
                    out.write_bytes(z.read(c["file"]))
                    sources[c["id"]] = out
                    recorded_text[c["id"]] = c["text"]
        elif a.dir:
            status = a.status or "unchecked"
            for p in sorted(Path(a.dir).iterdir()):
                if re.fullmatch(r"[A-Z]\d{1,3}(-\d{1,2})?", p.stem):
                    sources[p.stem] = p
        else:
            ap.error("give --zip or --dir")

        report = []
        for cid, src in sources.items():
            slot = cid.split("-")[0]
            if slot not in lines:
                report.append(f"{cid}: not in the script, skipped")
                continue
            line = lines[slot]
            if line["free"]:
                th = "free"  # improvised story line: whatever was said is right
            else:
                text = recorded_text.get(cid, line["text"])
                if text != line["text"]:
                    report.append(f"{cid}: recorded for older text, skipped (needs re-recording)")
                    continue
                th = text_hash(text)
            dst = AUDIO / f"{cid}.mp3"
            ms = process(src, dst)
            flag = " (very short)" if ms < 250 else ""
            manifest["clips"][cid] = {"file": f"audio/{cid}.mp3", "status": status, "slot": slot,
                                      "textHash": th, "durationMs": ms,
                                      "v": hashlib.sha1(dst.read_bytes()).hexdigest()[:8]}
            report.append(f"{cid}: {ms} ms, {status}{flag}")

    manifest["clips"] = dict(sorted(manifest["clips"].items(), key=lambda kv: (kv[0][0], int(kv[0][1:].split("-")[0]), int((kv[0].split("-") + ["1"])[1]))))
    MANIFEST.write_text(json.dumps(manifest, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print("\n".join(report))
    print(f"manifest: {len(manifest['clips'])} clips")


if __name__ == "__main__":
    main()
