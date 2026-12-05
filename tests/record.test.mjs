import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { textHash, flattenScript, firstOpenIndex, extFor, pickMime, assessTake } from '../app/recordlogic.js';
import { makeZip, crc32 } from '../app/zip.js';

const script = JSON.parse(readFileSync(new URL('../content/script/batch1.json', import.meta.url), 'utf8'));
const lines = flattenScript(script);
const NIQQUD = /[ְ-ׇּׁׂ]/;

test('script: unique ids, pointed text, valid addressee', () => {
  const ids = lines.map((l) => l.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const l of lines) {
    assert.ok(l.text && l.text.trim(), `${l.id} has text`);
    assert.match(l.text, NIQQUD, `${l.id} is pointed`);
    assert.ok(!/[A-Za-z]/.test(l.text), `${l.id} has no Latin letters in the Hebrew`);
    if (l.to) assert.ok(['boy', 'girl', 'both'].includes(l.to), `${l.id} addressee`);
  }
});

test('script: boy and girl guide lines are paired one to one', () => {
  const boy = lines.filter((l) => l.to === 'boy').length;
  const girl = lines.filter((l) => l.to === 'girl').length;
  assert.equal(boy, girl);
});

test('text hash changes when niqqud changes', () => {
  assert.notEqual(textHash('מָה'), textHash('מַה'));
  assert.equal(textHash('מָה'), textHash('מָה'));
});

test('first open line skips file A until the rest is done', () => {
  const clips = new Map();
  assert.equal(lines[firstOpenIndex(lines, clips, ['A'])].id, 'B1');
  for (const l of lines) if (l.fileId !== 'A') clips.set(l.id, { textHash: textHash(l.text) });
  assert.equal(lines[firstOpenIndex(lines, clips, ['A'])].id, 'A1');
});

test('a recording of old text counts as open', () => {
  const clips = new Map([['B1', { textHash: 'deadbeef' }]]);
  assert.equal(lines[firstOpenIndex(lines, clips, ['A'])].id, 'B1');
});

test('mime and extension helpers', () => {
  assert.equal(pickMime((t) => t === 'audio/mp4'), 'audio/mp4');
  assert.equal(pickMime(() => true), 'audio/webm;codecs=opus');
  assert.equal(extFor('audio/webm;codecs=opus'), 'webm');
  assert.equal(extFor('audio/mp4'), 'm4a');
});

test('take assessment rejects silence and very short takes', () => {
  assert.equal(assessTake({ peak: 0.5, durationMs: 300 }).ok, false);
  assert.equal(assessTake({ peak: 0.01, durationMs: 1500 }).ok, false);
  assert.deepEqual(assessTake({ peak: 0.5, durationMs: 1500 }), { ok: true, message: '' });
  assert.ok(assessTake({ peak: 0.05, durationMs: 1500 }).message);
});

test('zip writer: known crc and readable structure', () => {
  assert.equal(crc32(new TextEncoder().encode('123456789')), 0xcbf43926);
  const zip = makeZip([{ name: 'a.txt', data: new TextEncoder().encode('שלום') }]);
  const dv = new DataView(zip.buffer);
  assert.equal(dv.getUint32(0, true), 0x04034b50);
  assert.equal(dv.getUint32(zip.length - 22, true), 0x06054b50);
});
