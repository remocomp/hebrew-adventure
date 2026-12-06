// The five exercise templates. Each is data driven and reports one attempt:
// { correctFirst, correctFinal, hintMax, revealed, retries }.
// Rules: the target is never read aloud before an independent reading attempt; a hint that plays
// or shows the answer marks the attempt as assisted or revealed; errors are never punished.

import { INSTRUCTION } from './audio.js';
import { seededShuffle, hashString, spellingTiles, baseLetter } from './hebrew.js';
import { sfx } from './sfx.js';
import { fly, bounceBack, burst, centerOf } from './fx.js';
import { monsterSvg } from './world.js';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const ANIMALS = ['🐄', '🐻', '🐓', '🐐', '🦆'];
// Plays the scene's spoken reaction if one was recorded, else the plain guide line.
async function say(ctx, kind, fallback) {
  const r = ctx.react ? ctx.react(kind) : null;
  if (r) { await r.done; return r; }
  if (fallback) await ctx.audio.guide(fallback);
  return null;
}
const takeIndex = (id) => (id ? Number(String(id).split('-')[1] || 1) - 1 : 0);

// Scene dressing for the choice games: doors (letters), the hungry monster (syllables), signposts (reading).
const SCENES = {
  findLetter: {
    skin: 'door',
    async launch(b) { sfx.knock(); b.classList.add('knock'); await wait(420); b.classList.remove('knock'); return null; },
    right(b) { b.classList.add('door-open'); },
    wrong(b, id) {
      const a = el('span', 'door-animal', ANIMALS[takeIndex(id) % ANIMALS.length]);
      b.classList.add('door-open'); b.append(a);
      setTimeout(() => { a.remove(); b.classList.remove('door-open'); }, 2200);
    },
  },
  syllable: {
    skin: 'cookie',
    setup(root, ctx) {
      const m = el('div', 'monster');
      m.innerHTML = monsterSvg('open');
      root.prepend(m);
      ctx.monster = m;
    },
    async launch(b, o, ctx) {
      sfx.whoosh();
      const mouth = ctx.monster.getBoundingClientRect();
      const e = await fly(o.label, centerOf(b), { x: mouth.left + mouth.width / 2, y: mouth.top + mouth.height * 0.7 }, { arc: 80, size: 46, cls: 'cookie-fly' });
      return e;
    },
    right(b, flyer, ctx) { flyer?.remove(); ctx.monster.innerHTML = monsterSvg('chew'); ctx.monster.classList.add('chomp'); sfx.chomp(); },
    wrong(b, flyer, ctx) {
      ctx.monster.innerHTML = monsterSvg('spit'); sfx.spit();
      if (flyer) bounceBack(flyer, centerOf(b));
      setTimeout(() => { ctx.monster.innerHTML = monsterSvg('open'); }, 1400);
    },
  },
  readMatch: { skin: 'path', sign: true },
  sentencePick: { skin: 'path', sign: true },
};

const PROJECTILE = { football: { g: '⚽', spin: 720 }, gymnastics: { g: '🤸', spin: 360 }, none: { g: '⭐', spin: 360 } };

const CONFUSABLE = { L_BET: 'L_KAF', L_KAF: 'L_BET', L_DALET: 'L_RESH', L_RESH: 'L_DALET', L_HE: 'L_HET', L_HET: 'L_HE',
  L_VAV: 'L_ZAYIN', L_ZAYIN: 'L_VAV', L_GIMEL: 'L_NUN', L_NUN: 'L_GIMEL', L_AYIN: 'L_TSADI', L_TSADI: 'L_AYIN', L_MEM: 'L_TET', L_TET: 'L_MEM' };
const READ_TASKS = new Set(['readMatch', 'sentencePick']);

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}

// ---------- option builders ----------

function letterOptions(item, ctx) {
  const target = item.targetSkillIds[0];
  const letters = ctx.items.filter((i) => i.kind === 'letter' && i.id !== item.id);
  const n = ctx.ageBand === '5-7' ? 2 : 3;
  const known = (sid) => ctx.learner.skills[sid]?.introduced;
  const partner = letters.find((i) => i.targetSkillIds[0] === CONFUSABLE[target]);
  const pool = seededShuffle(letters.filter((i) => i !== partner), ctx.seed)
    .sort((a, b) => Number(!!known(b.targetSkillIds[0])) - Number(!!known(a.targetSkillIds[0])));
  const picks = [partner, ...pool].filter(Boolean).slice(0, n);
  return [item, ...picks].map((i) => ({ key: i.id, label: i.pointedText, correct: i.id === item.id }));
}

function syllableOptions(item, ctx) {
  const syl = ctx.items.filter((i) => i.kind === 'syllable' && i.id !== item.id);
  const introducedVowel = (v) => ctx.learner.skills['D_CV_' + v.toUpperCase()]?.introduced;
  const sameC = syl.filter((i) => i.consonant === item.consonant).sort((a, b) => Number(!!introducedVowel(b.vowel)) - Number(!!introducedVowel(a.vowel)));
  const sameV = syl.filter((i) => i.vowel === item.vowel && i.consonant !== item.consonant);
  const n = ctx.ageBand === '5-7' ? 2 : 3;
  const picks = [];
  const a = seededShuffle(sameC.slice(0, 3), ctx.seed);
  const b = seededShuffle(sameV, ctx.seed + 1);
  while (picks.length < n && (a.length || b.length)) {
    if (a.length) picks.push(a.shift());
    if (picks.length < n && b.length) picks.push(b.shift());
  }
  return [item, ...picks].map((i) => ({ key: i.id, label: i.pointedText, correct: i.id === item.id }));
}

function pictureOptions(item, ctx, pool) {
  const others = seededShuffle(pool.filter((p) => p !== item.picture), ctx.seed).slice(0, 2);
  return [item.picture, ...others].map((p) => ({ key: p, label: p, picture: true, correct: p === item.picture }));
}

// ---------- shared choice exercise ----------

function choiceExercise(root, ctx, { prompt, options, after }) {
  const { audio } = ctx;
  const res = { correctFirst: false, correctFinal: false, hintMax: 0, revealed: false, retries: 0 };
  let wrong = 0;
  let finished = false;

  const promptEl = el('div', 'prompt');
  if (prompt.text) {
    const t = el('div', 'target-text', prompt.text);
    t.lang = 'he';
    promptEl.append(t);
  } else {
    const ear = el('button', 'ear', '👂');
    ear.type = 'button';
    ear.setAttribute('aria-label', 'שמע שוב');
    ear.addEventListener('click', () => ctx.replay());
    promptEl.append(ear);
  }
  const grid = el('div', `options n${options.length}`);
  const order = seededShuffle(options, ctx.seed + 7);
  const buttons = order.map((o) => {
    const b = el('button', 'option' + (o.picture ? ' picture' : '') + ' skin-' + (ctx.theme || 'none'));
    b.append(el('span', 'opt-label', o.label));
    b.type = 'button';
    b.lang = 'he';
    b.dataset.key = o.key;
    b.addEventListener('click', () => choose(o, b));
    grid.append(b);
    return { o, b };
  });
  const scene = SCENES[ctx.template] || {};
  if (scene.sign) promptEl.classList.add('signpost');
  if (scene.skin) buttons.forEach(({ b }) => b.classList.add('skin-' + scene.skin));
  root.replaceChildren(promptEl, grid);
  if (scene.setup) scene.setup(root, ctx);

  function removeOneWrong() {
    const left = buttons.filter((x) => !x.o.correct && !x.b.disabled);
    if (left.length > 1 || (left.length === 1 && buttons.length > 2)) {
      const x = left[left.length - 1];
      x.b.disabled = true; x.b.classList.add('gone');
      return true;
    }
    return false;
  }
  function reveal() {
    res.revealed = true;
    buttons.find((x) => x.o.correct).b.classList.add('glow');
  }

  let busy = false;
  async function choose(o, b) {
    if (finished || b.disabled || busy) return;
    busy = true;
    audio.stop();
    let flyer = null;
    if (scene.launch) flyer = await scene.launch(b, o, ctx);
    else {
      const pj = PROJECTILE[ctx.theme] || PROJECTILE.none;
      sfx.kick();
      flyer = await fly(pj.g, (ctx.launchPoint ? ctx.launchPoint() : { x: innerWidth / 2, y: innerHeight - 80 }), centerOf(b), { spin: pj.spin, cls: 'ball' });
    }
    busy = false;
    if (o.correct) {
      finished = true;
      res.correctFinal = true;
      res.correctFirst = wrong === 0 && res.hintMax === 0 && !res.revealed;
      b.classList.add('right');
      if (scene.right) scene.right(b, flyer, ctx); else { flyer?.remove(); ctx.theme === 'football' ? sfx.net() : sfx.pop(); }
      sfx.correct();
      burst(b, ctx.theme === 'football' ? '⚽' : ctx.theme === 'gymnastics' ? '🎀' : '✦');
      buttons.forEach((x) => (x.b.disabled = true));
      ctx.setMood('happy');
      ctx.onResult?.(res.correctFirst);
      await say(ctx, 'right', 'correct');
      if (after) await after();
      ctx.done(res);
      return;
    }
    ctx.onResult?.(false);
    wrong++; res.retries++;
    b.classList.add('wrong'); b.disabled = true;
    setTimeout(() => b.classList.remove('wrong'), 500);
    if (wrong === 1) {
      const r = ctx.react ? ctx.react('wrong') : null;
      if (scene.wrong) scene.wrong(b, scene.launch === SCENES.findLetter.launch ? r?.id : flyer, ctx, r?.id);
      else if (flyer) { sfx.boing(); bounceBack(flyer, (ctx.launchPoint ? ctx.launchPoint() : { x: innerWidth / 2, y: innerHeight - 80 })); }
      if (r) await r.done; else await audio.guide('almost');
    } else {
      if (scene.wrong) scene.wrong(b, scene.launch === SCENES.findLetter.launch ? null : flyer, ctx);
      else if (flyer) { sfx.boing(); bounceBack(flyer, (ctx.launchPoint ? ctx.launchPoint() : { x: innerWidth / 2, y: innerHeight - 80 })); }
      if (wrong === 2) { await audio.guide('together'); res.hintMax = Math.max(res.hintMax, 1); removeOneWrong(); }
      else { await audio.guide('answer'); reveal(); }
    }
  }

  ctx.onHint(async () => {
    if (finished) return;
    const level = res.hintMax + 1;
    res.hintMax = Math.min(3, level);
    ctx.setMood('think');
    if (level === 1) { await audio.guide('hint'); if (!removeOneWrong()) reveal(); }
    else if (level === 2 && READ_TASKS.has(ctx.template) && prompt.revealClip) {
      // reading aloud the target is help: the answer now counts as assisted and revealed
      res.revealed = true;
      await audio.play(prompt.revealClip);
    } else if (level === 2) { await audio.guide('hint'); if (!removeOneWrong()) reveal(); }
    else reveal();
  });
}

// ---------- shared sequence exercise (word builder, sentence arranging) ----------

function sequenceExercise(root, ctx, { target, distractors, wordTiles }) {
  const { audio } = ctx;
  const res = { correctFirst: false, correctFinal: false, hintMax: 0, revealed: false, retries: 0 };
  let pos = 0, errors = 0, finished = false;

  const ear = el('button', 'ear', '👂');
  ear.type = 'button';
  ear.setAttribute('aria-label', 'שמע שוב');
  ear.addEventListener('click', () => ctx.replay());
  const scene = el('div', 'scene ' + (wordTiles ? 'train' : 'bridge'));
  const slots = el('div', 'slots' + (wordTiles ? ' words' : ''));
  const slotEls = target.map(() => { const s = el('div', 'slot'); slots.append(s); return s; });
  const tray = el('div', 'tray' + (wordTiles ? ' words' : ''));
  const tiles = seededShuffle([...target.map((t, i) => ({ t, i })), ...distractors.map((t) => ({ t, i: -1 }))], ctx.seed + 3)
    .map((x) => {
      const b = el('button', 'tile', x.t);
      b.type = 'button'; b.lang = 'he';
      b.addEventListener('click', () => tap(x, b));
      tray.append(b);
      return { ...x, b };
    });
  if (wordTiles) {
    scene.append(el('div', 'engine', '🚂'), slots);
  } else {
    const walker = el('div', 'walker', ctx.theme === 'gymnastics' ? '🤸' : ctx.theme === 'football' ? '⚽' : '🦉');
    scene.append(el('div', 'bank bank-start'), slots, el('div', 'bank bank-end', '🏁'), walker);
  }
  root.replaceChildren(ear, scene, tray);
  slotEls[0].classList.add('next');

  function nextTile() { return tiles.find((x) => !x.used && x.t === target[pos]); }
  function dropDistractors() { tiles.filter((x) => x.i === -1).forEach((x) => { x.b.disabled = true; x.b.classList.add('gone'); }); }
  function glowNext() { res.revealed = true; tiles.forEach((x) => x.b.classList.remove('glow')); nextTile()?.b.classList.add('glow'); }

  async function tap(x, b) {
    if (finished || x.used) return;
    if (x.t === target[pos]) {
      x.used = true;
      const slot = slotEls[pos];
      b.classList.add('placed'); b.disabled = true; b.classList.remove('glow');
      sfx.whoosh();
      fly(x.t, centerOf(b), centerOf(slot), { arc: 40, duration: 320, size: wordTiles ? 34 : 48, cls: 'tile-fly' }).then((e) => {
        e.remove();
        slot.textContent = x.t; slot.classList.add('filled'); sfx.place();
      });
      slot.classList.remove('next');
      pos++;
      if (pos === target.length) {
        finished = true;
        res.correctFinal = true;
        res.correctFirst = errors === 0 && res.hintMax === 0 && !res.revealed;
        await new Promise((r) => setTimeout(r, 380));
        root.classList.add('complete');
        sfx.correct();
        ctx.onResult?.(res.correctFirst);
        ctx.setMood('happy');
        await new Promise((r) => setTimeout(r, 900));
        await say(ctx, 'right', 'correct');
        await audio.play(ctx.item.audioAssetId);
        ctx.done(res);
        return;
      }
      slotEls[pos].classList.add('next');
      if (res.revealed) glowNext();
      return;
    }
    errors++; res.retries++;
    sfx.soft();
    ctx.onResult?.(false);
    b.classList.add('wrong'); setTimeout(() => b.classList.remove('wrong'), 500);
    if (errors === 1) {
      const r = ctx.react ? ctx.react('wrong') : null;
      if (!wordTiles && r) mudFall(root);
      if (r) await r.done; else await audio.guide('almost');
    } else if (errors === 2) { await audio.guide('together'); res.hintMax = Math.max(res.hintMax, 1); dropDistractors(); }
    else if (errors >= 3) { if (errors === 3) await audio.guide('answer'); glowNext(); }
  }

  ctx.onHint(async () => {
    if (finished) return;
    res.hintMax = Math.min(3, res.hintMax + 1);
    ctx.setMood('think');
    await audio.guide('hint');
    if (res.hintMax === 1 && tiles.some((x) => x.i === -1 && !x.b.disabled)) dropDistractors();
    else glowNext();
  });
}

// The wizard tries to cross the half-built bridge and drops into the mud.
function mudFall(root) {
  const scene = root.querySelector('.scene.bridge');
  if (!scene) return;
  const w = el('div', 'mud-wizard', '🧙');
  scene.append(w);
  sfx.boing();
  setTimeout(() => { sfx.splash(); scene.classList.add('splash'); }, 650);
  setTimeout(() => { w.remove(); scene.classList.remove('splash'); }, 2200);
}

// ---------- templates ----------

export const TEMPLATES = {
  findLetter: {
    promptIds: (item) => [item.audioAssetId],
    render(root, ctx) { choiceExercise(root, ctx, { prompt: {}, options: letterOptions(ctx.item, ctx) }); },
  },
  syllable: {
    promptIds: (item) => [item.audioAssetId],
    render(root, ctx) { choiceExercise(root, ctx, { prompt: {}, options: syllableOptions(ctx.item, ctx) }); },
  },
  readMatch: {
    promptIds: () => [],
    render(root, ctx) {
      const pool = ctx.items.filter((i) => i.kind === 'word' && i.picture).map((i) => i.picture);
      choiceExercise(root, ctx, {
        prompt: { text: ctx.item.pointedText, revealClip: ctx.item.audioAssetId },
        options: pictureOptions(ctx.item, ctx, pool),
        after: () => ctx.audio.play(ctx.item.audioAssetId),
      });
    },
  },
  sentencePick: {
    promptIds: () => [],
    render(root, ctx) {
      const pool = ['👨', '👴', '👩', '🐴'];
      choiceExercise(root, ctx, {
        prompt: { text: ctx.item.pointedText, revealClip: ctx.item.audioAssetId },
        options: pictureOptions(ctx.item, ctx, pool),
        after: () => ctx.audio.play(ctx.item.audioAssetId),
      });
    },
  },
  builder: {
    promptIds: (item) => [item.audioAssetId],
    render(root, ctx) {
      const target = spellingTiles(ctx.item.pointedText);
      const bases = new Set(target.map(baseLetter));
      const vowelLetters = new Set(['א', 'ה', 'ו', 'י']);
      const candidates = [];
      for (const w of ctx.items.filter((i) => i.kind === 'word' && i.id !== ctx.item.id)) {
        for (const t of spellingTiles(w.pointedText)) {
          const b = baseLetter(t);
          if (!bases.has(b) && !vowelLetters.has(b) && !candidates.includes(t)) candidates.push(t);
        }
      }
      const distractors = seededShuffle(candidates, ctx.seed).slice(0, ctx.ageBand === '5-7' ? 1 : 2);
      sequenceExercise(root, ctx, { target, distractors });
    },
  },
  arrange: {
    promptIds: (item) => [item.audioAssetId],
    render(root, ctx) {
      const target = ctx.item.words;
      const extra = ctx.items.filter((i) => i.kind === 'word' && !target.some((w) => w.startsWith(i.pointedText)));
      const distractors = seededShuffle(extra, ctx.seed).slice(0, 1).map((i) => i.pointedText);
      sequenceExercise(root, ctx, { target, distractors, wordTiles: true });
    },
  },
};

export function instructionKey(template) { return INSTRUCTION[template]; }
export function stepSeed(sessionId, index, itemId) { return hashString(`${sessionId}|${index}|${itemId}`); }
