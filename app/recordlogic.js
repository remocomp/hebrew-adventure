// Pure helpers for the recording screen, kept separate so they can be tested in Node.

// FNV-1a over UTF-16 code units: detects when a line's text changed after recording.
export function textHash(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

// Story and reaction lines are free: whatever was said is the clip, so they are never "out of date".
export function lineHash(line) {
  return line.free ? 'free' : textHash(line.text);
}

export function flattenScript(script) {
  const out = [];
  for (const f of script.files) {
    f.lines.forEach((l, posInFile) => out.push({ ...l, free: !!(script.free || f.free || l.free), fileId: f.id, posInFile }));
  }
  return out;
}

// Extra takes of the same moment are stored as "R2-2", "R2-3"...
export function variantKeys(clips, id) {
  return [...clips.keys()].filter((k) => k === id || k.startsWith(id + '-'))
    .sort((a, b) => (Number(a.split('-')[1] || 1) - Number(b.split('-')[1] || 1)));
}
export function nextVariantKey(clips, id) {
  const nums = variantKeys(clips, id).map((k) => Number(k.split('-')[1] || 1));
  return `${id}-${Math.max(1, ...nums) + 1}`;
}

// First line without a current recording, preferring files not listed in `later`.
export function firstOpenIndex(lines, clips, later = []) {
  const open = (l) => {
    const c = clips.get(l.id);
    return !c || c.textHash !== lineHash(l);
  };
  let i = lines.findIndex((l) => !later.includes(l.fileId) && open(l));
  if (i === -1) i = lines.findIndex(open);
  return i === -1 ? 0 : i;
}

export function pickMime(isSupported) {
  const prefs = ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/mp4', 'audio/webm'];
  return prefs.find((t) => { try { return isSupported(t); } catch (_) { return false; } }) || '';
}

export function extFor(mime = '') {
  if (mime.includes('webm')) return 'webm';
  if (mime.includes('ogg')) return 'ogg';
  if (mime.includes('mp4') || mime.includes('aac')) return 'm4a';
  if (mime.includes('wav')) return 'wav';
  return 'audio';
}

// ok:false means the take is not kept. ok:true with a message is kept but worth a look.
export function assessTake({ peak, durationMs }) {
  if (durationMs < 500) return { ok: false, message: 'קצר מדי. לחץ הקלט, אמור את השורה, ואז עצור.' };
  if (peak < 0.02) return { ok: false, message: 'לא נשמע כלום. בדוק שהמיקרופון לא מכוסה ונסה שוב.' };
  if (peak < 0.08) return { ok: true, message: 'נשמר, אבל חלש. עדיף להקליט שוב קרוב יותר לטלפון.' };
  if (peak > 0.985) return { ok: true, message: 'נשמר, אבל חזק מדי ועלול להיות מעוות. עדיף להקליט שוב קצת יותר רחוק.' };
  return { ok: true, message: '' };
}
