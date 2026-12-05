"""Turns recordings into the app's audio clips and updates audio/manifest.json.

  python3 -I scripts/ingest_audio.py --zip hebrew-recordings-batch1-....zip
      Recorder export. Omer heard each take when he recorded it, so these are 'approved'.
  python3 -I scripts/ingest_audio.py --dir path/to/clips --status unchecked
      Clips cut from a long file; 'unchecked' until Omer listens to them.

Each clip: trim silence at both ends, level to a common loudness, short fades, mono MP3.
The text hash ties a clip to the exact pointed text it was recorded for: if the script
text changes later, the app stops using the clip until it is recorded again.
"""
import argparse, hashlib, json, re, subprocess, sys, tempfile, zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
AUDIO = ROOT / "audio"
MANIFEST = AUDIO / "manifest.json"
SCRIPT = ROOT / "content/script/batch1.json"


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


def process(src: Path, dst: Path):
    with tempfile.TemporaryDirectory() as tmp:
        trimmed = Path(tmp) / "t.wav"
        trim = ("silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.08,"
                "areverse,silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.15,areverse,"
                "highpass=f=70")
        r = run(["ffmpeg", "-nostdin", "-hide_banner", "-loglevel", "error", "-y", "-i", str(src),
                 "-af", trim, "-ac", "1", "-ar", "44100", str(trimmed)])
        if r.returncode:
            raise RuntimeError(r.stderr)
        mv = mean_volume(trimmed)
        gain = 0.0 if mv is None else max(-12.0, min(18.0, -20.0 - mv))
        dur = float(run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0",
                         str(trimmed)]).stdout.strip() or 0)
        fade_out = max(0.0, dur - 0.06)
        af = f"volume={gain:.2f}dB,alimiter=limit=0.89:level=false,afade=t=in:d=0.01,afade=t=out:st={fade_out:.3f}:d=0.06"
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

    script = json.loads(SCRIPT.read_text(encoding="utf-8"))
    lines = {l["id"]: l for f in script["files"] for l in f["lines"]}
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
                    if not re.fullmatch(r"[A-Z]\d{1,3}\.(webm|ogg|m4a|wav|audio)", name):
                        print("skipping unexpected file", name, file=sys.stderr)
                        continue
                    out = Path(tmp) / name
                    out.write_bytes(z.read(c["file"]))
                    sources[c["id"]] = out
                    recorded_text[c["id"]] = c["text"]
        elif a.dir:
            status = a.status or "unchecked"
            for p in sorted(Path(a.dir).iterdir()):
                if re.fullmatch(r"[A-Z]\d{1,3}", p.stem):
                    sources[p.stem] = p
        else:
            ap.error("give --zip or --dir")

        report = []
        for cid, src in sources.items():
            if cid not in lines:
                report.append(f"{cid}: not in the script, skipped")
                continue
            text = recorded_text.get(cid, lines[cid]["text"])
            if text != lines[cid]["text"]:
                report.append(f"{cid}: recorded for older text, skipped (needs re-recording)")
                continue
            dst = AUDIO / f"{cid}.mp3"
            ms = process(src, dst)
            flag = " (very short)" if ms < 250 else ""
            manifest["clips"][cid] = {"file": f"audio/{cid}.mp3", "status": status,
                                      "textHash": text_hash(text), "durationMs": ms,
                                      "v": hashlib.sha1(dst.read_bytes()).hexdigest()[:8]}
            report.append(f"{cid}: {ms} ms, {status}{flag}")

    manifest["clips"] = dict(sorted(manifest["clips"].items(), key=lambda kv: (kv[0][0], int(kv[0][1:]))))
    MANIFEST.write_text(json.dumps(manifest, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print("\n".join(report))
    print(f"manifest: {len(manifest['clips'])} clips")


if __name__ == "__main__":
    main()
