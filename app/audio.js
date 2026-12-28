// All sound the child hears comes from recorded clips. There is no text to speech anywhere.
// Child mode plays only approved clips whose text hash matches the current script text.
// Preview mode (adult only) also plays unchecked clips and shows a caption where a clip is missing.

import { textHash } from './recordlogic.js';

const GUIDE = {
  welcome: 'A1', tomorrow: 'A7', thisLetter: 'A6', hint: 'A5', correct: ['A2', 'A3', 'A4'],
  start: ['A8', 'B1'], listen: ['A9', 'B2'], tapLetter: ['A10', 'B3'], readPick: ['A11', 'B4'],
  readSentence: ['A12', 'B5'], build: ['A13', 'B6'], hintOffer: ['A14', 'B7'], replayOffer: ['A15', 'B8'],
  almost: ['A16', 'B9'], together: ['A17', 'B10'], answer: ['A18', 'B11'], done: ['A19', 'B12'],
  found: ['A20', 'B13'], seeYou: ['A21', 'B14'], glad: ['A22', 'B15'], celebrate: ['A23', 'B16'],
};

export class AudioBank {
  constructor() {
    this.clips = {};
    this.lines = {};
    this.preview = false;
    this.gender = 'boy';
    this.el = new Audio();
    this.el.preload = 'auto';
    this.token = 0;
    this.onCaption = () => {};
    this.correctTurn = 0;
  }

  async load() {
    const [m, ...scripts] = await Promise.all([
      fetch('audio/manifest.json', { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : { clips: {} })).catch(() => ({ clips: {} })),
      fetch('content/script/batch1.json', { cache: 'no-cache' }).then((r) => r.json()),
      ...['story1', 'batch2', 'story2', 'batch3', 'story3', 'batch4', 'story4'].map((n) => fetch(`content/script/${n}.json`, { cache: 'no-cache' }).then((r) => r.json()).catch(() => ({ files: [] }))),
    ]);
    this.clips = m.clips || {};
    for (const s of scripts) for (const f of s.files) for (const l of f.lines) this.lines[l.id] = { ...l, free: !!(s.free || f.free || l.free) };
    this.turns = {};
  }

  line(id) { return this.lines[id] || this.lines[String(id).split('-')[0]]; }
  matches(id) {
    const c = this.clips[id];
    const l = this.line(id);
    return !!c && !!l && (l.free ? c.textHash === 'free' : c.textHash === textHash(l.text));
  }
  approved(id) { return this.matches(id) && this.clips[id].status === 'approved'; }
  available(id) { return this.matches(id); }

  // Story moments: every recorded take of a slot, played in turn so it stays fresh.
  takes(slot) {
    return Object.keys(this.clips).filter((k) => (k === slot || k.startsWith(slot + '-')) && (this.preview ? this.available(k) : this.approved(k)));
  }
  has(slot) { return this.takes(slot).length > 0; }
  pick(slot) {
    const t = this.takes(slot);
    if (!t.length) return null;
    const n = (this.turns[slot] = (this.turns[slot] || 0) + 1);
    return t[(n - 1) % t.length];
  }
  playSlot(slot) { const id = this.pick(slot); return id ? this.play(id) : Promise.resolve(); }
  ok(id) { return this.preview ? true : this.approved(id); }

  guideId(key) {
    const v = GUIDE[key];
    if (!v) return null;
    if (key === 'correct') return v[this.correctTurn++ % v.length];
    return Array.isArray(v) ? v[this.gender === 'girl' ? 1 : 0] : v;
  }
  guideOk(key) { const id = this.guideId(key); if (key === 'correct') this.correctTurn--; return id && this.ok(id); }

  // Settles the clip that was playing, so nothing waits forever when another clip interrupts it.
  settle() { const r = this._resolve; this._resolve = null; if (r) r(); }

  idle() { return !this._resolve; }

  stop() {
    this.token++;
    this.el.pause();
    this.settle();
    this.onCaption(null);
  }

  // Plays one clip. Resolves when it ends (or right away if it cannot be played).
  play(id) {
    this.settle();
    const my = ++this.token;
    const playable = this.preview ? this.available(id) : this.approved(id);
    if (!playable) {
      if (this.preview && this.line(id) && !this.line(id).free) {
        this.onCaption({ id, text: this.line(id).text });
        return new Promise((res) => setTimeout(() => { if (my === this.token) this.onCaption(null); res(); }, 1400));
      }
      return Promise.resolve();
    }
    this.onCaption(this.preview && this.clips[id].status !== 'approved' ? { id, text: '(לא נבדק) ' + this.line(id).text, soft: true } : null);
    return new Promise((resolve) => {
      const done = () => {
        if (this._resolve === done) this._resolve = null;
        this.el.onended = this.el.onerror = null;
        if (my === this.token) this.onCaption(null);
        resolve();
      };
      this._resolve = done;
      this.el.onended = done;
      this.el.onerror = done;
      this.el.src = this.clips[id].file + (this.clips[id].v ? '?v=' + this.clips[id].v : '');
      this.el.play().catch(done);
    });
  }

  // Plays clips one after another; stops if something else starts playing meanwhile.
  async sequence(ids) {
    for (const id of ids) {
      if (!id) continue;
      const before = this.token;
      await this.play(id);
      if (this.token !== before + 1) return false;
    }
    return true;
  }

  guide(key) { return this.play(this.guideId(key)); }

  // Adult-facing diagnostics.
  report(requiredIds) {
    const r = { approved: [], unchecked: [], missing: [], stale: [] };
    for (const id of requiredIds) {
      const c = this.clips[id];
      if (!c) r.missing.push(id);
      else if (!this.available(id)) r.stale.push(id);
      else if (c.status === 'approved') r.approved.push(id);
      else r.unchecked.push(id);
    }
    return r;
  }
}

export const INSTRUCTION = {
  findLetter: 'tapLetter', syllable: 'listen', readMatch: 'readPick', builder: 'build',
  sentencePick: 'readSentence', arrange: 'listen', story: 'readSentence', runner: 'readPick', penalty: 'readSentence', command: 'readSentence',
};
