// The five exercise templates. Each is data driven and reports one attempt:
// { correctFirst, correctFinal, hintMax, revealed, retries }.
// Rules: the target is never read aloud before an independent reading attempt; a hint that plays
// or shows the answer marks the attempt as assisted or revealed; errors are never punished.

import { INSTRUCTION } from './audio.js';
import { seededShuffle, hashString, spellingTiles, baseLetter } from './hebrew.js';
import { sfx } from './sfx.js';
import { fly, bounceBack, burst, centerOf, confetti } from './fx.js';
import { monsterSvg, wizardSvg } from './world.js';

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
  L_VAV: 'L_ZAYIN', L_ZAYIN: 'L_VAV', L_GIMEL: 'L_NUN', L_NUN: 'L_GIMEL', L_AYIN: 'L_TSADI', L_TSADI: 'L_AYIN', L_MEM: 'L_TET', L_TET: 'L_MEM',
  L_VET: 'L_BET', L_CHAF: 'L_KAF', L_FE: 'L_PE', L_KAF_FINAL: 'L_NUN_FINAL', L_PE_FINAL: 'L_TSADI_FINAL', L_TSADI_FINAL: 'L_PE_FINAL' };
const READ_TASKS = new Set(['readMatch', 'sentencePick', 'story', 'penalty']);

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

const SOUND_OF_SKILL = { L_KAF: 'k', L_QOF: 'k', L_TAV: 't', L_TET: 't', L_ALEF: '0', L_AYIN: '0', L_CHAF: 'x', L_HET: 'x', L_VET: 'v', L_VAV: 'v' };
const SOUND_OF_LETTER = { 'כ': 'k', 'ך': 'k', 'ק': 'k', 'ת': 't', 'ט': 't', 'א': '0', 'ע': '0', 'ס': 's', 'מ': 'm', 'ם': 'm', 'נ': 'n', 'ן': 'n', 'צ': 'ts', 'ץ': 'ts', 'פ': 'p', 'ף': 'p' };
const soundOfLetter = (b) => SOUND_OF_LETTER[b] || b;
// by tile, so the dagesh decides: בּ b / ב v, כּ k / כ ch, פּ p / פ f
function soundOfTile(t) {
  const b = baseLetter(t), hard = t.includes('\u05BC');
  if (b === 'ב') return hard ? 'b' : 'v';
  if (b === 'כ' || b === 'ך') return hard ? 'k' : 'x';
  if (b === 'ח') return 'x';
  if (b === 'פ' || b === 'ף') return hard ? 'p' : 'f';
  if (b === 'ו') return 'v';
  return soundOfLetter(b);
}

function syllableOptions(item, ctx) {
  const syl = ctx.items.filter((i) => i.kind === 'syllable' && i.id !== item.id);
  const introducedVowel = (v) => ctx.learner.skills['D_CV_' + v.toUpperCase()]?.introduced;
  // never offer a second syllable that sounds the same (כָּ and קָ, תָּ and טָ, אָ and עָ)
  const soundOf = (i) => i.sound || SOUND_OF_SKILL[i.consonant] || i.consonant;
  const sameSound = (i) => soundOf(i) === soundOf(item) && i.vowel === item.vowel;
  const fresh = syl.filter((i) => !sameSound(i));
  const sameC = fresh.filter((i) => i.consonant === item.consonant).sort((a, b) => Number(!!introducedVowel(b.vowel)) - Number(!!introducedVowel(a.vowel)));
  const sameV = fresh.filter((i) => i.vowel === item.vowel && soundOf(i) !== soundOf(item));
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

const NATURE = ['🍄', '🐿️', '🌰', '🪵', '🐞', '🦋', '🐌', '🪨', '🦔', '🍂'];

function pictureOptions(item, ctx, pool, n = 2) {
  const extra = n > 3 ? NATURE : [];
  const others = seededShuffle([...new Set(pool.filter((p) => p !== item.picture))], ctx.seed).slice(0, Math.min(n, 5));
  const fill = seededShuffle(extra, ctx.seed + 1).slice(0, Math.max(0, n - others.length));
  return [item.picture, ...others, ...fill].map((p) => ({ key: p, label: p, picture: true, correct: p === item.picture }));
}

// "🐟|in|🧺": the same things in a different arrangement are the distractors, so the whole sentence must be read.
function compositeOptions(item, ctx) {
  const [s, rel, o] = item.picture.split('|');
  const all = ctx.items.filter((i) => i.picture && i.picture.includes('|')).map((i) => i.picture);
  const subjects = [...new Set(all.map((p) => p.split('|')[0]))];
  const objects = [...new Set(all.map((p) => p.split('|')[2]))];
  const cands = new Set([
    `${s}|${rel === 'in' ? 'on' : 'in'}|${o}`,
    ...objects.filter((x) => x !== o).map((x) => `${s}|${rel}|${x}`),
    ...subjects.filter((x) => x !== s).map((x) => `${x}|${rel}|${o}`),
  ]);
  cands.delete(item.picture);
  const n = ctx.ageBand === '5-7' ? 2 : 3;
  const picks = seededShuffle([...cands], ctx.seed).slice(0, n);
  return [item.picture, ...picks].map((p) => ({ key: p, label: p, picture: true, composite: true, correct: p === item.picture }));
}

function compositeNode(p) {
  const [s, rel, o] = p.split('|');
  const box = el('span', 'composite rel-' + rel);
  box.append(el('span', 'c-obj', o), el('span', 'c-subj', s));
  return box;
}

// ---------- island missions: the reading is the action ----------
const MISSIONS = {
  // the lake: hear it, then fish the right fish
  lake: {
    skin: 'fish', grid: 'pond',
    place(b, i, n, ctx) {
      b.style.setProperty('--row', String(i));
      b.style.setProperty('--dur', (7 + ((i * 3 + (ctx.seed % 5)) % 5)) + 's');
      b.style.setProperty('--delay', (-(i * 1.7 + (ctx.seed % 3))) + 's');
    },
    setup(root, ctx) {
      const bucket = el('div', 'bucket', '🪣');
      root.append(bucket);
      ctx.bucket = bucket;
    },
    async launch(b) {
      const r = b.getBoundingClientRect();
      b.classList.add('hooked');
      sfx.whoosh();
      await fly('🪝', { x: r.left + r.width / 2, y: 40 }, centerOf(b), { arc: 0, duration: 380, size: 40 }).then((e) => e.remove());
      return null;
    },
    right(b, flyer, ctx) { sfx.splash(); fly(b.textContent, centerOf(b), centerOf(ctx.bucket), { arc: 120, size: 40, cls: 'fish-fly' }).then((e) => e.remove()); b.classList.add('caught'); },
    wrong(b) { sfx.splash(); b.classList.remove('hooked'); b.classList.add('flee'); setTimeout(() => b.classList.remove('flee'), 1600); },
  },
  // the forest: read the sign, find the thing hidden among the trees
  forest: {
    skin: 'hidden', grid: 'woods', sign: true,
    place(b, i, n, ctx) {
      const cols = n > 6 ? 4 : 3;
      const row = Math.floor(i / cols), col = i % cols;
      const jx = ((ctx.seed >> (i % 8)) % 9) - 4, jy = ((ctx.seed >> ((i + 3) % 8)) % 7) - 3;
      b.style.left = `calc(${(col + 0.5) * (100 / cols)}% + ${jx}% - 38px)`;
      b.style.top = `calc(${(row + 0.5) * (100 / Math.ceil(n / cols))}% + ${jy}% - 38px)`;
    },
    setup(root, ctx) {
      const woods = root.querySelector('.woods');
      ['🌳', '🌲', '🌳', '🌴', '🌲', '🌳'].forEach((t, k) => {
        const d = el('span', 'tree', t);
        d.style.left = ((k * 17 + (ctx.seed % 11)) % 92) + '%';
        d.style.top = ((k * 29 + 7) % 80) + '%';
        woods.prepend(d);
      });
      const bag = el('div', 'bucket', '🎒');
      root.append(bag);
      ctx.bucket = bag;
    },
    async launch(b) { sfx.tap(); return null; },
    right(b, flyer, ctx) { sfx.pop(); fly(b.textContent, centerOf(b), centerOf(ctx.bucket), { arc: 120, size: 48 }).then((e) => e.remove()); b.classList.add('found'); },
    wrong(b) { sfx.boing(); b.classList.add('wiggle'); setTimeout(() => b.classList.remove('wiggle'), 600); },
  },
  // the wizard's letters: read a whole sentence, pick the matching picture
  tower: { skin: 'frame', scroll: true, async launch(b) { sfx.tap(); return null; } },
  // the cave: the wizard's story book
  cave: { skin: 'frame', async launch(b) { sfx.tap(); return null; } },
  // the beach: a message in a bottle, without niqqud
  beach: { skin: 'shell', sign: true, promptCls: 'bottle-note', async launch(b) { sfx.splash(); return null; } },
};

// ---------- shared choice exercise ----------

function choiceExercise(root, ctx, { prompt, options, after }) {
  const { audio } = ctx;
  const res = { correctFirst: false, correctFinal: false, hintMax: 0, revealed: false, retries: 0 };
  let wrong = 0;
  let finished = false;

  const promptEl = el('div', 'prompt');
  if (prompt.passage) {
    const t = el('div', 'passage', prompt.passage);
    t.lang = 'he';
    const q = el('div', 'question', prompt.question);
    q.lang = 'he';
    promptEl.classList.add('story-prompt');
    promptEl.append(t, q);
  } else if (prompt.text) {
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
    const b = el('button', 'option' + (o.picture ? ' picture' : '') + ' skin-' + (ctx.theme || 'none') + (o.cls ? ' ' + o.cls : ''));
    if (o.composite) b.append(compositeNode(o.label)); else b.append(el('span', 'opt-label', o.label));
    b.setAttribute('aria-label', o.composite ? 'תמונה' : o.label);
    b.type = 'button';
    b.lang = 'he';
    b.dataset.key = o.key;
    b.addEventListener('click', () => choose(o, b));
    grid.append(b);
    return { o, b };
  });
  const scene = (ctx.template === 'penalty' && PITCH) || (ctx.mission && MISSIONS[ctx.mission]) || SCENES[ctx.template] || {};
  if (scene.sign) promptEl.classList.add('signpost');
  if (scene.skin) buttons.forEach(({ b }) => b.classList.add('skin-' + scene.skin));
  if (scene.grid) grid.classList.add(scene.grid);
  if (scene.place) buttons.forEach(({ b }, i) => scene.place(b, i, buttons.length, ctx));
  if (scene.scroll) promptEl.classList.add('scroll');
  if (scene.promptCls) promptEl.classList.add(scene.promptCls);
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
  const river = ctx.mission === 'river' && !wordTiles;
  const scene = el('div', 'scene ' + (wordTiles ? 'train' : river ? 'river-bank' : 'bridge'));
  const slots = el('div', 'slots' + (wordTiles ? ' words' : ''));
  const slotEls = target.map(() => { const s = el('div', 'slot'); slots.append(s); return s; });
  const tray = el('div', 'tray' + (wordTiles ? ' words' : '') + (river ? ' stones' : ''));
  const tiles = seededShuffle([...target.map((t, i) => ({ t, i })), ...distractors.map((t) => ({ t, i: -1 }))], ctx.seed + 3)
    .map((x) => {
      const b = el('button', 'tile', x.t);
      b.type = 'button'; b.lang = 'he';
      b.addEventListener('click', () => tap(x, b));
      tray.append(b);
      return { ...x, b };
    });
  let hopper = null;
  if (wordTiles) {
    scene.append(el('div', 'engine', '🚂'), slots);
  } else if (river) {
    // far bank shows the word as it is built; the stones are in the river below
    scene.append(el('div', 'flag', '🏁'), slots);
    hopper = el('div', 'hopper');
    hopper.innerHTML = '<span>🦉</span>';
    tray.append(hopper);
    tiles.forEach((x, k) => { x.b.classList.add('stone'); x.b.style.setProperty('--bob', (k % 3) * 0.4 + 's'); });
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
      if (hopper) {
        const tr = tray.getBoundingClientRect(), br = b.getBoundingClientRect();
        hopper.style.transform = `translate(${br.left - tr.left + br.width / 2 - 22}px, ${br.top - tr.top - 34}px)`;
        hopper.classList.remove('hop'); void hopper.offsetWidth; hopper.classList.add('hop');
        b.classList.add('stepped');
      } else {
        b.classList.add('placed');
      }
      b.disabled = true; b.classList.remove('glow');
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
        if (hopper) { hopper.style.transform = 'translate(0, -160px)'; hopper.classList.add('hop'); }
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
    if (hopper) { b.classList.add('sink'); sfx.splash(); setTimeout(() => b.classList.remove('sink'), 1500); }
    ctx.onResult?.(false);
    b.classList.add('wrong'); setTimeout(() => b.classList.remove('wrong'), 500);
    if (errors === 1) {
      const r = ctx.react ? ctx.react('wrong') : null;
      if (!wordTiles && !river && r) mudFall(root);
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


// ---------- the runner: read the word on the banner, run through the gate with its picture ----------
// One gate per exercise. Speed grows with the streak of first-try answers, so a fluent reader is fast.
function runnerExercise(root, ctx) {
  const { audio, item } = ctx;
  const st = ctx.store;
  const res = { correctFirst: false, correctFinal: false, hintMax: 0, revealed: false, retries: 0 };
  const young = ctx.ageBand === '5-7';
  const lanes = young ? 2 : 3;
  const pool = ctx.items.filter((i) => i.kind === 'word' && i.picture).map((i) => i.picture);
  const opts = pictureOptions(item, ctx, pool, lanes - 1);
  const order = seededShuffle(opts, ctx.seed + 3);
  st.runStreak = st.runStreak || 0;

  const scene = el('div', 'runner');
  const banner = el('div', 'run-banner', item.displayText || item.pointedText); banner.lang = 'he';
  const hud = el('div', 'run-hud');
  const road = el('div', 'run-road');
  const sodi = el('div', 'run-sodi', '🏃');
  sodi.style.setProperty('--lane', String((lanes - 1) / 2)); sodi.style.setProperty('--lanes', String(lanes));
  scene.append(banner, hud, road, sodi);
  root.replaceChildren(scene);
  const drawHud = () => { hud.textContent = `🔥 ${st.runStreak}   🏆 ${st.runBest || 0}`; };
  drawHud();

  const gates = order.map((o, i) => {
    const g = el('button', 'run-gate');
    g.type = 'button';
    g.style.setProperty('--lane', String(i)); g.style.setProperty('--lanes', String(lanes));
    g.append(el('span', 'run-pic', o.label));
    g.addEventListener('click', () => choose(o, g, i));
    road.append(g);
    return { o, g };
  });
  let wrong = 0, finished = false, timer = null, anim = [];
  const speedMs = () => Math.max(young ? 5000 : 2600, (young ? 10000 : 7000) - st.runStreak * (young ? 300 : 450)) + wrong * 2000;
  scene.style.setProperty('--road-speed', Math.max(0.25, 1.2 - st.runStreak * 0.07) + 's');

  function startGates() {
    if (finished) return;
    const ms = speedMs();
    anim.forEach((a) => a.cancel());
    anim = gates.filter((x) => !x.g.disabled).map(({ g }, _, all) => { const off = (Number(g.style.getPropertyValue('--lane')) - (lanes - 1) / 2) * (lanes === 2 ? 34 : 31); return g.animate(
      [{ transform: 'translate(-50%, 0) scale(.35)', top: '4%', left: `${50 + off * 0.3}%` }, { transform: 'translate(-50%, 0) scale(1.1)', top: '58%', left: `${50 + off}%` }],
      { duration: ms, easing: 'cubic-bezier(.5,0,.9,.6)', fill: 'forwards' }); });
    clearTimeout(timer);
    timer = setTimeout(() => { if (!finished) crash(null); }, ms);
  }
  // the gate starts moving when the instruction has finished
  (async () => { for (let i = 0; i < 80 && !audio.idle(); i++) await wait(100); startGates(); })();

  function moveTo(i) { sodi.style.setProperty('--lane', String(i)); sodi.style.setProperty('--lanes', String(lanes)); sodi.classList.add('steer'); }
  async function choose(o, g, i) {
    if (finished || g.disabled || g.classList.contains('hit')) return;
    clearTimeout(timer);
    audio.stop();
    moveTo(i);
    if (o.correct) {
      finished = true;
      anim.forEach((a) => a.pause());
      res.correctFinal = true;
      res.correctFirst = wrong === 0 && res.hintMax === 0 && !res.revealed;
      st.runStreak = res.correctFirst ? st.runStreak + 1 : 0;
      const record = st.runStreak > (st.runBest || 0);
      if (record) st.runBest = st.runStreak;
      drawHud();
      g.classList.add('pass'); sfx.dash(); burst(g, '⭐', 8);
      gates.forEach((x) => (x.g.disabled = true));
      ctx.onResult?.(res.correctFirst);
      sodi.classList.add('dash');
      await audio.play(item.audioAssetId);
      if (record && st.runBest >= 5 && st.runBest % 5 === 0 && ctx.react) { const r = ctx.react('record'); if (r) await r.done; }
      ctx.done(res);
      return;
    }
    crash(g);
  }
  async function crash(g) {
    anim.forEach((a) => a.pause());
    ctx.onResult?.(false);
    st.runStreak = 0; drawHud();
    wrong++; res.retries++;
    sfx.crash();
    sodi.classList.remove('dash'); sodi.classList.add('crash');
    if (g) { g.classList.add('hit'); g.disabled = true; }
    const r = ctx.react ? ctx.react('wrong') : null;
    if (r) await r.done; else await wait(900);
    sodi.classList.remove('crash');
    if (wrong === 2) { res.hintMax = Math.max(res.hintMax, 1); removeOne(); }
    if (wrong >= 3) { res.revealed = true; gates.find((x) => x.o.correct).g.classList.add('glow'); }
    startGates();
  }
  function removeOne() {
    const left = gates.filter((x) => !x.o.correct && !x.g.disabled);
    if (left.length) { const x = left[left.length - 1]; x.g.disabled = true; x.g.classList.add('gone'); return true; }
    return false;
  }
  ctx.onHint(async () => {
    if (finished) return;
    res.hintMax = Math.min(3, res.hintMax + 1);
    if (res.hintMax === 2) { res.revealed = true; await audio.play(item.audioAssetId); return; }
    if (!removeOne()) { res.revealed = true; gates.find((x) => x.o.correct).g.classList.add('glow'); }
  });
}

// ---------- penalties: read the coach's command, kick at the right spot. The keeper is Belagan. ----------
const GOAL_POS = { TL: [18, 22], TR: [82, 22], C: [50, 50], BL: [18, 78], BR: [82, 78] };
function penaltyOptions(item, ctx) {
  const posList = ['TL', 'TR', 'C', 'BL', 'BR'];
  const glyphs = seededShuffle(item.targets, ctx.seed + 11);
  return posList.map((pos, i) => {
    const [g, size] = glyphs[i].split(':');
    const correct = item.answerPos ? pos === item.answerPos : glyphs[i] === item.answer;
    return { key: pos, label: g, picture: true, cls: size ? 'size-' + size : '', correct };
  });
}
const PITCH = {
  skin: 'target', grid: 'goal', promptCls: 'coach',
  place(b) { const [x, y] = GOAL_POS[b.dataset.key]; b.style.left = x + '%'; b.style.top = y + '%'; },
  setup(root, ctx) {
    const goal = root.querySelector('.goal');
    const keeper = el('div', 'keeper');
    keeper.innerHTML = wizardSvg('smug');
    goal.append(keeper);
    ctx.keeper = keeper;
    ctx.goal = goal;
  },
  async launch(b, o, ctx) {
    const k = ctx.keeper;
    const [bx, by] = GOAL_POS[b.dataset.key];
    // the keeper guesses: on a right answer always the wrong way
    const away = Object.entries(GOAL_POS).filter(([p]) => p !== b.dataset.key);
    const [, [kx, ky]] = o.correct ? away[ctx.seed % away.length] : [null, [bx, by]];
    sfx.kick();
    const from = { x: innerWidth / 2, y: innerHeight - 90 };
    const ball = fly('⚽', from, centerOf(b), { spin: 900, arc: 60, duration: 560, cls: 'ball' });
    setTimeout(() => { k.style.left = kx + '%'; k.style.top = ky + '%'; k.classList.add('dive'); }, 120);
    return ball;
  },
  right(b, flyer, ctx) {
    sfx.net(); flyer.then?.((e) => e.remove()); flyer.remove?.();
    ctx.goal.classList.remove('shake'); void ctx.goal.offsetWidth; ctx.goal.classList.add('shake');
    ctx.keeper.innerHTML = wizardSvg('angry');
    confetti({ count: 50, x: innerWidth / 2, y: innerHeight * 0.4 });
  },
  wrong(b, flyer, ctx) {
    sfx.boing(); flyer?.then?.((e) => e.remove()); flyer?.remove?.();
    ctx.keeper.classList.add('caught');
    setTimeout(() => { ctx.keeper.classList.remove('caught', 'dive'); ctx.keeper.style.left = '50%'; ctx.keeper.style.top = '86%'; }, 1100);
  },
};

// ---------- do what it says: drag (or tap, then tap) each thing to its place ----------
const PLACES_DO = { hat: '🎩', box: '📦', bucket: '🪣', chair: '🪑', tree: '🌳' };
function commandExercise(root, ctx) {
  const { audio, item } = ctx;
  const res = { correctFirst: false, correctFinal: false, hintMax: 0, revealed: false, retries: 0 };
  let wrong = 0, step = 0, finished = false, selected = null;
  const todo = item.moves.map(([o, p]) => ({ o, p, done: false }));

  const promptEl = el('div', 'prompt');
  const t = el('div', 'target-text do-text', item.pointedText); t.lang = 'he';
  promptEl.append(t);
  const board = el('div', 'do-board');
  const placesRow = el('div', 'do-places');
  const placeEls = item.places.map((p) => {
    const d = el('button', 'do-place');
    d.type = 'button'; d.dataset.place = p;
    if (p === 'head') { d.classList.add('head'); d.innerHTML = wizardSvg('smug'); }
    else d.append(el('span', 'do-place-icon', PLACES_DO[p]));
    d.append(el('span', 'do-in'));
    d.addEventListener('click', () => { if (selected) drop(selected, d); });
    placesRow.append(d);
    return d;
  });
  const tray = el('div', 'do-tray');
  const objEls = seededShuffle(item.objects, ctx.seed + 5).map((g) => {
    const b = el('button', 'do-obj', g);
    b.type = 'button'; b.dataset.obj = g;
    b.addEventListener('pointerdown', (e) => startDrag(e, b));
    tray.append(b);
    return b;
  });
  board.append(placesRow, tray);
  root.replaceChildren(promptEl, board);

  function select(b) { objEls.forEach((x) => x.classList.toggle('sel', x === b)); selected = b; sfx.tap(); }
  function startDrag(e, b) {
    if (finished || b.disabled) return;
    e.preventDefault();
    const r = b.getBoundingClientRect();
    const sx = e.clientX, sy = e.clientY;
    let moved = false;
    const ghost = b.cloneNode(true);
    ghost.classList.add('ghost');
    const move = (ev) => {
      if (!moved && Math.hypot(ev.clientX - sx, ev.clientY - sy) < 8) return;
      if (!moved) { moved = true; document.body.append(ghost); b.classList.add('lifted'); }
      ghost.style.left = (ev.clientX - r.width / 2) + 'px'; ghost.style.top = (ev.clientY - r.height / 2) + 'px';
    };
    const up = (ev) => {
      removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up);
      if (!moved) { select(b); return; }
      ghost.remove(); b.classList.remove('lifted');
      const under = document.elementFromPoint(ev.clientX, ev.clientY)?.closest('.do-place');
      if (under) drop(b, under);
    };
    addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up);
  }
  async function drop(b, placeEl) {
    if (finished) return;
    audio.stop();
    selected = null; objEls.forEach((x) => x.classList.remove('sel'));
    const obj = b.dataset.obj, place = placeEl.dataset.place;
    const match = todo.find((m) => !m.done && m.o === obj && m.p === place);
    const inOrder = !item.ordered || (match && todo.indexOf(match) === step);
    if (match && inOrder) {
      match.done = true; step++;
      sfx.place();
      await fly(obj, centerOf(b), centerOf(placeEl), { arc: 90, size: 48 }).then((e) => e.remove());
      b.disabled = true; b.classList.add('used');
      placeEl.querySelector('.do-in').textContent += obj;
      placeEl.classList.add('got');
      burst(placeEl, '✦', 6);
      if (todo.every((m) => m.done)) return finish();
      return;
    }
    ctx.onResult?.(false);
    wrong++; res.retries++;
    sfx.boing();
    b.classList.add('wrong'); placeEl.classList.add('wrong');
    setTimeout(() => { b.classList.remove('wrong'); placeEl.classList.remove('wrong'); }, 500);
    const r = ctx.react ? ctx.react('wrong') : null;
    if (r) await r.done; else await audio.guide('almost');
    if (wrong >= 3) showNext(true);
  }
  function showNext(withPlace) {
    const m = todo.find((x) => !x.done);
    if (!m) return;
    objEls.find((x) => x.dataset.obj === m.o)?.classList.add('glow');
    if (withPlace) { res.revealed = true; placeEls.find((x) => x.dataset.place === m.p)?.classList.add('glow'); }
  }
  async function finish() {
    finished = true;
    res.correctFinal = true;
    res.correctFirst = wrong === 0 && res.hintMax === 0 && !res.revealed;
    sfx.correct();
    ctx.setMood('happy');
    ctx.onResult?.(res.correctFirst);
    await say(ctx, 'right', 'correct');
    await audio.play(item.audioAssetId);
    ctx.done(res);
  }
  ctx.onHint(async () => {
    if (finished) return;
    res.hintMax = Math.min(3, res.hintMax + 1);
    if (res.hintMax === 1) { await audio.guide('hint'); showNext(false); }
    else if (res.hintMax === 2) { res.revealed = true; await audio.play(item.audioAssetId); }
    else showNext(true);
  });
}

export const TEMPLATES = {
  penalty: {
    promptIds: () => [],
    render(root, ctx) {
      choiceExercise(root, ctx, {
        prompt: { text: ctx.item.pointedText, revealClip: ctx.item.audioAssetId },
        options: penaltyOptions(ctx.item, ctx),
        after: () => ctx.audio.play(ctx.item.audioAssetId),
      });
    },
  },
  command: {
    promptIds: () => [],
    render(root, ctx) { commandExercise(root, ctx); },
  },
  runner: {
    promptIds: () => [],
    render(root, ctx) { runnerExercise(root, ctx); },
  },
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
        options: pictureOptions(ctx.item, ctx, pool, ctx.mission === 'forest' ? (ctx.ageBand === '5-7' ? 5 : 7) : ctx.ageBand === '5-7' ? 2 : 3),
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
        options: ctx.item.picture.includes('|') ? compositeOptions(ctx.item, ctx) : pictureOptions(ctx.item, ctx, pool),
        after: () => ctx.audio.play(ctx.item.audioAssetId),
      });
    },
  },
  story: {
    promptIds: () => [],
    render(root, ctx) {
      const it = ctx.item;
      const all = [...it.answerSet, ...it.distractors];
      const options = all.map((v) => (it.answerKind === 'words'
        ? { key: v, label: v, correct: v === it.answerSet[0] }
        : { key: v, label: v, picture: true, composite: it.answerKind === 'scenes', correct: v === it.answerSet[0] }));
      choiceExercise(root, ctx, {
        prompt: { passage: it.pointedText, question: it.question, revealClip: it.audioAssetId },
        options,
        after: () => ctx.audio.play(it.audioAssetId),
      });
    },
  },
  builder: {
    promptIds: (item) => [item.audioAssetId],
    render(root, ctx) {
      const target = spellingTiles(ctx.item.pointedText);
      const bases = new Set(target.map(soundOfTile));
      const vowelLetters = new Set(['א', 'ה', 'ו', 'י']);
      const candidates = [];
      for (const w of ctx.items.filter((i) => i.kind === 'word' && i.id !== ctx.item.id)) {
        for (const t of spellingTiles(w.pointedText)) {
          const b = baseLetter(t);
          if (!bases.has(soundOfTile(t)) && !vowelLetters.has(b) && !candidates.includes(t)) candidates.push(t);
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
