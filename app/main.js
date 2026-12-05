import { AudioBank } from './audio.js';
import { load, save, askPersistence } from './store.js';
import { planSession, recordAttempt, markIntroduced, itemCountsBySkill } from './engine.js';
import { TEMPLATES, instructionKey, stepSeed } from './exercises.js';
import { guideSvg, mapSvg, CREATURES, AREAS, nextCreature } from './world.js';
import { openParent, runSetup } from './parent.js';

const app = {
  state: load(),
  audio: new AudioBank(),
  curriculum: null,
  items: [],
  counts: {},
};
window.__app = app; // for tests and debugging

const $ = (s) => document.querySelector(s);
function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
function button(cls, label, aria, onClick) {
  const b = el('button', cls, label); b.type = 'button'; if (aria) b.setAttribute('aria-label', aria);
  b.addEventListener('click', onClick); return b;
}

export function persist() { save(app.state); }

async function boot() {
  const [cur, it] = await Promise.all([
    fetch('content/skills.json', { cache: 'no-cache' }).then((r) => r.json()),
    fetch('content/items.json', { cache: 'no-cache' }).then((r) => r.json()),
    app.audio.load(),
  ]);
  app.curriculum = cur;
  app.items = it.items;
  app.counts = itemCountsBySkill(app.items);
  app.audio.onCaption = showCaption;
  askPersistence();
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
  route();
}

export function route() {
  const s = app.state;
  if (!s.profile) { runSetup(app, () => route()); return; }
  app.audio.gender = s.profile.gender;
  app.audio.preview = false;
  document.body.dataset.age = s.profile.ageBand;
  document.body.dataset.theme = s.profile.theme;
  home();
}

// ---------- caption bubble (adult preview only) ----------
function showCaption(c) {
  let b = $('#caption');
  if (!c) { if (b) b.hidden = true; return; }
  if (!b) { b = el('div', 'caption'); b.id = 'caption'; b.setAttribute('role', 'status'); document.body.append(b); }
  b.textContent = (c.soft ? '' : '🔇 ') + c.text;
  b.lang = 'he';
  b.classList.toggle('soft', !!c.soft);
  b.hidden = false;
}

// ---------- home / map ----------
function home() {
  const s = app.state;
  app.audio.stop();
  const root = $('#root');
  const older = s.profile.ageBand === '8-11';
  const screen = el('section', 'home');
  const map = el('div', 'map');
  map.innerHTML = mapSvg(s.rewards.length % 12 || (s.rewards.length ? 12 : 0), older);
  const guide = el('button', 'guide-btn');
  guide.type = 'button';
  guide.setAttribute('aria-label', 'סודי');
  guide.innerHTML = guideSvg('idle');
  guide.addEventListener('click', () => app.audio.guide(s.sessions.length ? 'glad' : 'welcome'));

  const plan = currentOrNewPlan();
  const play = button('play-btn', s.current ? '▶' : '▶', s.current ? 'להמשיך' : 'לשחק', () => startSession());
  const album = button('round-btn album-btn', '📖', 'האלבום', () => showAlbum());
  const gear = button('gear-btn', '⚙', 'אזור הורים', () => openParent(app));
  const count = el('div', 'reward-count');
  count.append(el('span', '', String(s.rewards.length)), el('span', 'icon', '✦'));

  screen.append(map, gear, count, guide, play, album);
  if (!plan.steps.length && !plan.intros.length) {
    play.disabled = true;
    const note = el('div', 'adult-note');
    note.append(el('strong', '', '🔇 עוד אין הקלטות מאושרות לשחק איתן.'), el('span', '', ' מבוגר: פתח את אזור ההורים ⚙ כדי לראות מה חסר.'));
    screen.append(note);
  }
  root.replaceChildren(screen);
}

function currentOrNewPlan() {
  const s = app.state;
  if (s.current && Date.now() - s.current.startedAt < 12 * 3600e3) return s.current.plan;
  s.current = null;
  return makePlan(s.learner, (id) => app.audio.ok(id));
}

function makePlan(learner, audioOk) {
  const templateOk = (t) => {
    const id = app.audio.guideId(instructionKey(t));
    return id && audioOk(id);
  };
  const plan = planSession(learner, app.curriculum, app.items, audioOk, Date.now(), {
    templateOk, ageBand: app.state.profile.ageBand,
  });
  plan.intros = plan.intros.filter((id) => introAvailable(id, learner, audioOk));
  return plan;
}

function introAvailable(skillId, learner, audioOk) {
  return introClips(skillId, learner).some(audioOk);
}

function introClips(skillId, learner) {
  const skill = app.curriculum.skills.find((x) => x.id === skillId);
  if (!skill || !skill.intro) return [];
  if (skill.intro === 'letter') return app.items.filter((i) => i.kind === 'letter' && i.targetSkillIds[0] === skillId).map((i) => i.audioAssetId);
  if (skill.intro === 'vowel') return app.items.filter((i) => i.kind === 'syllable' && i.targetSkillIds[0] === skillId).map((i) => i.audioAssetId);
  return app.items.filter((i) => i.targetSkillIds.includes(skillId)).slice(0, 3).map((i) => i.audioAssetId);
}

// ---------- session ----------
export function startSession(opts = {}) {
  const s = app.state;
  const preview = !!opts.preview;
  app.audio.preview = preview;
  let run;
  if (preview) {
    const learner = JSON.parse(JSON.stringify(s.learner));
    run = { id: 'preview-' + Date.now(), plan: makePlan(learner, (id) => app.audio.ok(id)), index: 0, startedAt: Date.now(), learner, preview: true };
  } else {
    if (!s.current) {
      const plan = makePlan(s.learner, (id) => app.audio.ok(id));
      if (!plan.steps.length) return home();
      s.current = { id: 's' + Date.now(), plan, index: 0, startedAt: Date.now(), first: s.sessions.length === 0 };
      persist();
    }
    run = s.current;
  }
  const steps = [...run.plan.intros.map((skillId) => ({ type: 'intro', skillId })), ...run.plan.steps];
  run.steps = steps;
  sessionScreen(run, preview);
}

function sessionScreen(run, preview) {
  const root = $('#root');
  const screen = el('section', 'session');
  if (preview) screen.append(el('div', 'preview-banner', 'תצוגה מקדימה למבוגר · לא נשמר'));
  const top = el('div', 'session-top');
  const exit = button('round-btn exit-btn', '✕', 'יציאה למפה', () => { app.audio.stop(); preview ? openParent(app) : home(); });
  const dots = el('div', 'dots');
  run.steps.forEach(() => dots.append(el('span', 'dot')));
  top.append(exit, dots);
  const stage = el('div', 'stage');
  const dock = el('div', 'dock');
  const guide = el('div', 'guide-mini');
  guide.innerHTML = guideSvg('idle');
  const speaker = button('round-btn speaker-btn', '🔊', 'שמע שוב', () => replay());
  const hint = button('round-btn hint-btn', '💡', 'רמז', () => hintFn && hintFn());
  dock.append(guide, speaker, hint);
  screen.append(top, stage, dock);
  root.replaceChildren(screen);

  let hintFn = null;
  let replay = () => {};
  let lead = [];
  const firstPlay = (clips) => { const l = lead; lead = []; return app.audio.sequence([...l, ...clips]); };
  const setMood = (m) => { guide.innerHTML = guideSvg(m); if (m !== 'idle') setTimeout(() => (guide.innerHTML = guideSvg('idle')), 1600); };

  const learner = preview ? run.learner : app.state.learner;

  async function next() {
    hintFn = null;
    [...dots.children].forEach((d, i) => d.classList.toggle('on', i < run.index));
    if (run.index >= run.steps.length) return finish(run, preview);
    const step = run.steps[run.index];
    // greeting plays once, at the start of a session, before the first step's own audio
    lead = run.index === 0 && !preview ? [app.audio.guideId(run.first ? 'welcome' : 'glad'), app.audio.guideId('start')] : [];
    if (step.type === 'intro') return intro(step);
    exercise(step);
  }

  function advance() { run.index++; if (!preview) persist(); next(); }

  function intro(step) {
    hint.disabled = true;
    const skill = app.curriculum.skills.find((x) => x.id === step.skillId);
    const box = el('div', 'intro');
    const clips = [];
    if (skill.intro === 'letter') {
      const item = app.items.find((i) => i.kind === 'letter' && i.targetSkillIds[0] === skill.id);
      const big = button('intro-letter', item.pointedText, 'שמע', () => app.audio.sequence([app.audio.guideId('thisLetter'), item.audioAssetId]));
      big.lang = 'he';
      box.append(big);
      clips.push(app.audio.guideId('thisLetter'), item.audioAssetId);
    } else {
      const list = app.items.filter((i) => i.targetSkillIds.includes(skill.id) && app.audio.ok(i.audioAssetId)
        && i.prerequisiteSkillIds.every((p) => p === skill.id || learner.skills[p]?.introduced)).slice(0, skill.intro === 'vowel' ? 5 : 3);
      const row = el('div', 'intro-row');
      for (const i of list) {
        const b = button('intro-item', '', 'שמע', () => app.audio.play(i.audioAssetId));
        const t = el('span', 'intro-text', i.pointedText); t.lang = 'he';
        b.append(t);
        if (i.picture) b.append(el('span', 'intro-pic', i.picture));
        row.append(b);
        clips.push(i.audioAssetId);
      }
      box.append(row);
    }
    const go = button('next-btn', '←', 'הבא', () => { app.audio.stop(); markIntroduced(learner, skill.id, Date.now()); advance(); });
    box.append(go);
    stage.replaceChildren(box);
    replay = () => app.audio.sequence(clips);
    firstPlay(clips);
  }

  function exercise(step) {
    hint.disabled = false;
    const item = app.items.find((i) => i.id === step.itemId);
    const tpl = TEMPLATES[step.template];
    const instr = app.audio.guideId(instructionKey(step.template));
    const promptClips = [instr, ...tpl.promptIds(item)];
    replay = () => app.audio.sequence(promptClips);
    const box = el('div', 'exercise t-' + step.template);
    stage.replaceChildren(box);
    let done = false;
    tpl.render(box, {
      audio: app.audio, item, items: app.items, learner, template: step.template,
      ageBand: app.state.profile.ageBand, seed: stepSeed(run.id, run.index, item.id),
      replay: () => replay(), setMood, onHint: (fn) => (hintFn = fn),
      done: (res) => {
        if (done) return; done = true;
        const attempt = {
          t: Date.now(), sessionId: run.id, itemId: item.id, contentVersion: item.version, skillIds: [step.skillId],
          template: step.template, role: step.role, ...res,
        };
        const rec = recordAttempt(learner, attempt, app.counts);
        if (!preview) { app.state.attempts.push(rec); }
        setTimeout(advance, 500);
      },
    });
    firstPlay(promptClips);
  }

  next();
}

async function finish(run, preview) {
  const s = app.state;
  const root = $('#root');
  const creature = nextCreature(s.rewards);
  if (!preview) {
    s.learner.sessions = (s.learner.sessions || 0) + 1;
    s.rewards.push({ creatureId: creature.id, at: Date.now(), sessionId: run.id });
    s.sessions.push({ id: run.id, start: run.startedAt, end: Date.now(), steps: run.steps.length,
      objective: run.plan.objective, reason: run.plan.reason });
    s.current = null;
    persist();
  }
  const screen = el('section', 'reward');
  const chest = el('div', 'chest', '🎁');
  const card = el('div', 'creature-card' + (creature.golden ? ' golden' : '') + ' theme-' + s.profile.theme);
  card.append(el('div', 'creature', creature.e));
  card.hidden = true;
  const back = button('next-btn', '🗺️', 'חזרה למפה', () => { app.audio.stop(); preview ? openParent(app) : home(); });
  back.hidden = true;
  screen.append(chest, card, back);
  root.replaceChildren(screen);
  await app.audio.guide('done');
  chest.classList.add('open');
  await new Promise((r) => setTimeout(r, 600));
  chest.hidden = true; card.hidden = false;
  await app.audio.sequence([app.audio.guideId('found'), app.audio.guideId('celebrate'), app.audio.guideId('seeYou')]);
  back.hidden = false;
}

function showAlbum() {
  const s = app.state;
  app.audio.stop();
  const root = $('#root');
  const screen = el('section', 'album');
  const top = el('div', 'session-top');
  top.append(button('round-btn exit-btn', '✕', 'חזרה למפה', () => home()));
  screen.append(top);
  const owned = new Map();
  s.rewards.forEach((r) => owned.set(r.creatureId, (owned.get(r.creatureId) || 0) + 1));
  AREAS.forEach((name, a) => {
    const sec = el('div', 'album-area area-' + a);
    const grid = el('div', 'album-grid');
    for (const c of CREATURES.filter((x) => x.area === a)) {
      const has = owned.get(c.id);
      const cell = el('div', 'album-cell' + (has ? ' has' : '') + (c.golden ? ' golden' : '') + ' theme-' + s.profile.theme);
      cell.append(el('span', 'creature', has ? c.e : '?'));
      if (has > 1) cell.append(el('span', 'times', '×' + has));
      grid.append(cell);
    }
    sec.append(grid);
    screen.append(sec);
  });
  root.replaceChildren(screen);
}

export { app, home, makePlan };
boot().catch((e) => {
  const r = document.getElementById('root');
  r.textContent = 'שגיאה בטעינה. בדוק חיבור לאינטרנט ונסה לרענן.';
  console.error(e);
});
