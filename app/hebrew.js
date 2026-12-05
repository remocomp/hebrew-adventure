// Hebrew text helpers. Letters with niqqud are handled as grapheme clusters, never by naive indexing.

const seg = typeof Intl !== 'undefined' && Intl.Segmenter ? new Intl.Segmenter('he', { granularity: 'grapheme' }) : null;

export function graphemes(text) {
  if (seg) return [...seg.segment(text)].map((s) => s.segment);
  // fallback: attach combining marks (U+0591–U+05C7) to the preceding base letter
  const out = [];
  for (const ch of text) {
    if (/[֑-ׇ]/.test(ch) && out.length) out[out.length - 1] += ch;
    else out.push(ch);
  }
  return out;
}

export function baseLetter(cluster) {
  return cluster.replace(/[֑-ׇ]/g, '');
}

// Tiles for spelling: letters with their points; spaces and punctuation are not tiles.
export function spellingTiles(word) {
  return graphemes(word).filter((g) => /[א-ת]/.test(g));
}

// Deterministic shuffle so the same child sees a stable but varied order (no luck involved).
export function seededShuffle(list, seed) {
  const a = list.slice();
  let s = (seed >>> 0) || 1;
  for (let i = a.length - 1; i > 0; i--) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    const j = s % (i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function hashString(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
  return h;
}
