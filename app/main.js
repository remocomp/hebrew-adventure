import { AudioBank } from './audio.js';
import { load, save, askPersistence } from './store.js';
import { planSession, recordAttempt, markIntroduced, itemCountsBySkill, stageProgress, isFastTrack } from './engine.js';
import { TEMPLATES, instructionKey, stepSeed } from './exercises.js';
import { guideSvg, mapSvg, CREATURES, AREAS, nextCreature, wizardSvg, islandSvg, PLACES } from './world.js';
import { openParent, runSetup } from './parent.js';
import { sfx } from './sfx.js';
import { confetti, burst, centerOf } from './fx.js';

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

// Story reaction moments per game (recorded, improvised takes). Missing ones fall back to plain guide lines.
const REACT = {
  findLetter: { intro: 'R1', wrong: 'R2', right: 'R3' },
  syllable: { intro: 'R4', wrong: 'R5', right: 'R6' },
  builder: { intro: 'R7', wrong: 'R8', right: 'R9' },
  readMatch: { intro: 'R10', wrong: 'R11', right: 'R12' },
  sentencePick: { intro: 'R10', wrong: 'R11', right: 'R12' },
  arrange: { wrong: 'R14', right: 'R13' },
};
const BOSS_EVERY = 4;

// Each game lives in a place on the island.
const MISSION_OF = { penalty: 'pitch', command: 'yard', runner: 'track', findLetter: 'lake', syllable: 'lake', readMatch: 'forest', builder: 'river', sentencePick: 'tower', arrange: 'station', story: 'cave' };
// Reaction moments per place, first recorded one wins. R* are stage 1 lines that still fit the scene.
const MISSION_REACT = {
  lake: { intro: ['M4'], wrong: ['M6'], right: ['M5', 'R3'] },
  forest: { intro: ['M7'], wrong: ['M9', 'R11'], right: ['M8', 'R12'] },
  river: { intro: ['M10'], wrong: ['M11'], right: ['M12', 'R9'] },
  tower: { intro: ['M13'], wrong: ['M15', 'R11'], right: ['M14', 'R12'] },
  station: { wrong: ['R14'], right: ['R13'] },
  cave: { intro: ['V2'], wrong: ['V4'], right: ['V3'] },
  track: { intro: ['O11'], wrong: ['O13'], right: [], record: ['O12'] },
  pitch: { intro: ['O6'], wrong: ['O8'], right: ['O7'] },
  yard: { intro: ['O9'], wrong: [], right: ['O10'] },
  beach: { intro: ['O2'], wrong: ['O4'], right: ['O3'] },
};
function missionOf(step) {
  if (step.type !== 'intro') {
    if (step.template === 'readMatch' && app.items.find((i) => i.id === step.itemId)?.unpointed) return 'beach';
    return MISSION_OF[step.template] || 'lake';
  }
  const sk = app.curriculum.skills.find((x) => x.id === step.skillId);
  return sk && sk.intro === 'word' ? 'forest' : 'lake';
}
const firstSlot = (slots) => (slots || []).find((sl) => app.audio.has(sl)) || null;
const isStage = (n, learner) => app.curriculum.skills.some((sk) => sk.stage === n && learner.skills[sk.id]?.introduced);
const isStage2 = (learner) => isStage(2, learner);
// the stage this session is about: the highest stage among the skills it teaches or practises
const runStage = (run) => Math.max(1, ...run.steps.map((st) => app.curriculum.skills.find((x) => x.id === st.skillId)?.stage || 1));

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
export function sessionsToday() {
  const d = new Date().toDateString();
  return app.state.sessions.filter((x) => x.end && new Date(x.end).toDateString() === d).length;
}
function capReached() {
  const cap = app.state.settings.dailyCap ?? 3;
  return cap > 0 && sessionsToday() >= cap;
}

function home() {
  const s = app.state;
  app.audio.stop();
  if (!s.current && capReached()) return sleeping();
  const root = $('#root');
  const older = s.profile.ageBand === '8-11';
  const screen = el('section', 'home');
  const map = el('div', 'map');
  const ownedIds = [...new Set(s.rewards.map((r) => r.creatureId))];
  const owned = ownedIds.map((id) => CREATURES.find((c) => c.id === id)).filter(Boolean);
  map.innerHTML = mapSvg(s.rewards.length % 12 || (s.rewards.length ? 12 : 0), older, owned, s.rewards.length);
  map.addEventListener('click', (e) => {
    const t = e.target.closest('.map-creature');
    if (!t) return;
    sfx.boing();
    t.classList.remove('jump'); void t.getBBox(); t.classList.add('jump');
  });
  const guide = el('button', 'guide-btn');
  guide.type = 'button';
  guide.setAttribute('aria-label', 'סודי');
  guide.innerHTML = guideSvg('idle');
  guide.addEventListener('click', () => { sfx.unlock(); guide.classList.remove('wiggle'); void guide.offsetWidth; guide.classList.add('wiggle'); app.audio.has('X6') ? app.audio.playSlot('X6') : app.audio.guide(s.sessions.length ? 'glad' : 'welcome'); });

  const plan = currentOrNewPlan();
  const play = button('play-btn', '▶', s.current ? 'להמשיך' : 'לשחק', () => { sfx.unlock(); sfx.whoosh(); startSession(); });
  const album = button('round-btn album-btn', '📖', 'האלבום', () => { sfx.unlock(); sfx.tap(); showAlbum(); });
  const gear = button('gear-btn', '⚙', 'אזור הורים', () => openParent(app));
  const count = el('div', 'reward-count');
  count.append(el('span', '', String(s.rewards.length)), el('span', 'icon', '✦'));

  screen.append(map, gear, count, guide, play, album);
  const stage = stageStatus();
  if (stage.locked && !s.current) {
    const rev = ensureRun(false);
    if (rev) return explorer(rev);
  }
  if (stage.locked && !s.current) {
    // Everything recorded so far is mastered: the island waits for the next stage, so play does not turn into repetition.
    play.hidden = true;
    guide.innerHTML = guideSvg('think');
    const gate = el('button', 'gate');
    gate.type = 'button';
    gate.setAttribute('aria-label', 'השלב הבא בבנייה');
    gate.append(el('span', 'gate-sign', '🚧'), el('span', 'gate-lock', '🔒'), el('span', 'gate-trophy', '🏆'));
    gate.addEventListener('click', () => { sfx.unlock(); sfx.boing(); gate.classList.remove('wiggle'); void gate.offsetWidth; gate.classList.add('wiggle'); app.audio.has('X8') ? app.audio.playSlot('X8') : app.audio.guide('seeYou'); });
    screen.append(gate);
    if (app.audio.has('X7') && !app.gateSaid) { app.gateSaid = true; setTimeout(() => app.audio.playSlot('X7').catch(() => {}), 700); }
    confetti({ count: 30 });
  } else if (plan.steps.length || plan.intros.length) {
    const run = ensureRun(false);
    if (run) return explorer(run);
  } else {
    play.disabled = true;
    const note = el('div', 'adult-note');
    note.append(el('strong', '', '🔇 עוד אין הקלטות מאושרות לשחק איתן.'), el('span', '', ' מבוגר: פתח את אזור ההורים ⚙ כדי לראות מה חסר.'));
    screen.append(note);
  }
  root.replaceChildren(screen);
}

// Enough for today: the island sleeps until tomorrow. Spaced days help memory, and keep new content from running out in a day.
function sleeping() {
  const s = app.state;
  const A = app.audio;
  const screen = el('section', 'explorer sleeping');
  const box = el('div', 'island-box');
  box.innerHTML = islandSvg(true);
  const moon = el('div', 'moon', '🌙');
  const sodi = button('island-avatar sleepy', '', 'סודי', () => {
    sfx.unlock(); sfx.boing();
    A.has('Y1') ? A.playSlot('Y1') : A.guide('tomorrow');
  });
  sodi.innerHTML = guideSvg('think') + '<span class="zzz">💤</span>';
  sodi.style.left = '50%'; sodi.style.top = '52%';
  box.append(moon, sodi);
  const gear = button('gear-btn', '⚙', 'אזור הורים', () => { A.stop(); openParent(app); });
  const album = button('round-btn album-btn', '📖', 'האלבום', () => { sfx.unlock(); sfx.tap(); showAlbum(); });
  const count = el('div', 'reward-count');
  count.append(el('span', '', String(s.rewards.length)), el('span', 'icon', '✦'));
  screen.append(box, gear, count, album);
  $('#root').replaceChildren(screen);
  if (!app.sleepSaid) { app.sleepSaid = true; setTimeout(() => (A.has('Y1') ? A.playSlot('Y1') : A.guide('tomorrow')).catch(() => {}), 600); }
}

export function stageStatus() {
  const s = app.state;
  const audioOk = (id) => app.audio.ok(id);
  const templateOk = (t) => { const id = app.audio.guideId(instructionKey(t)); return id && audioOk(id); };
  const p = stageProgress(s.learner, app.curriculum, app.items, audioOk, Date.now(), { templateOk });
  if (p.complete && !s.stageDoneAt) { s.stageDoneAt = Date.now(); persist(); }
  if (!p.complete && s.stageDoneAt) { s.stageDoneAt = null; s.settings.allowReplay = false; persist(); }
  return { ...p, locked: p.complete && !s.settings.allowReplay };
}

function currentOrNewPlan() {
  const s = app.state;
  if (s.current && Date.now() - s.current.startedAt < 12 * 3600e3) return s.current.plan;
  s.current = null;
  return makePlan(s.learner, (id) => app.audio.ok(id));
}

function makePlan(learner, audioOk, extra = {}) {
  const templateOk = (t) => {
    const id = app.audio.guideId(instructionKey(t));
    return id && audioOk(id);
  };
  const plan = planSession(learner, app.curriculum, app.items, audioOk, Date.now(), {
    templateOk, ageBand: app.state.profile.ageBand, fastTrack: isFastTrack(learner), ...extra,
  });
  plan.intros = plan.intros.filter((id) => introAvailable(id, learner, audioOk));
  // words the child has met run on the track: same reading, against the clock
  const runnable = plan.steps.filter((st) => st.template === 'readMatch' && st.role !== 'probe'
    && (st.role !== 'objective' || (learner.skills[st.skillId]?.attempts.length || 0) >= 4));
  if (runnable.length >= 3 && templateOk('runner')) runnable.forEach((st) => (st.template = 'runner'));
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
// A session is a set of tasks spread over places on the island; the child chooses where to go.
function ensureRun(preview) {
  const s = app.state;
  app.audio.preview = !!preview;
  let run;
  if (preview) {
    if (!app.previewRun) {
      const learner = JSON.parse(JSON.stringify(s.learner));
      app.previewRun = { id: 'preview-' + Date.now(), plan: makePlan(learner, (id) => app.audio.ok(id)), startedAt: Date.now(), learner, preview: true };
    }
    run = app.previewRun;
  } else {
    if (s.current && Date.now() - s.current.startedAt > 12 * 3600e3) s.current = null;
    if (!s.current) {
      if (capReached()) return null;
      // stage finished: only a short review when something is due, nothing new
      const locked = stageStatus().locked;
      const today = new Date().toDateString();
      if (locked && s.lastReviewDay === today) return null; // one short review a day while waiting for the next stage
      const plan = makePlan(s.learner, (id) => app.audio.ok(id), locked ? { reviewOnly: true, length: 5 } : {});
      if (!plan.steps.length) return null;
      s.runStreak = 0;
      s.current = { id: 's' + Date.now(), plan, startedAt: Date.now(), first: s.sessions.length === 0, review: locked };
      if (locked) s.lastReviewDay = today;
    }
    run = s.current;
  }
  if (!run.steps) run.steps = [...run.plan.intros.map((skillId) => ({ type: 'intro', skillId })), ...run.plan.steps];
  if (!run.done) run.done = run.steps.map((_, i) => i < (run.index || 0));
  if (run.boss === undefined && run.review) run.boss = false;
  if (run.boss === undefined) {
    const A = app.audio;
    run.boss = !preview && (s.sessions.length % BOSS_EVERY === BOSS_EVERY - 1) && (A.has('K1') || A.has('J1'));
  }
  if (!preview) persist();
  return run;
}

export function startSession(opts = {}) {
  if (opts.preview) app.previewRun = null;
  const run = ensureRun(!!opts.preview);
  if (!run) return home();
  explorer(run);
}

function pendingIn(run, mission) {
  return run.steps.map((st, i) => i).filter((i) => !run.done[i] && (!mission || missionOf(run.steps[i]) === mission));
}

function explorer(run) {
  const s = app.state;
  const A = app.audio;
  const preview = !!run.preview;
  A.preview = preview;
  A.stop();
  const older = s.profile.ageBand === '8-11';
  const screen = el('section', 'explorer');
  if (preview) screen.append(el('div', 'preview-banner', 'תצוגה מקדימה למבוגר · לא נשמר'));
  const box = el('div', 'island-box');
  box.innerHTML = islandSvg(older);
  s.discovered = s.discovered || [];
  const here = run.pos || { x: 50, y: 52 };
  const avatar = el('div', 'island-avatar');
  avatar.innerHTML = guideSvg('idle');
  avatar.style.left = here.x + '%'; avatar.style.top = here.y + '%';
  const places = run.boss ? ['tower'] : Object.keys(PLACES);
  // in a battle every task is fought at the tower
  const filt = (m) => (run.boss ? null : m);
  for (const m of places) {
    const pend = pendingIn(run, filt(m)).length;
    const total = run.boss ? run.steps.length : run.steps.filter((st) => missionOf(st) === m).length;
    const known = s.discovered.includes(m) || preview;
    const spot = el('button', 'spot' + (pend ? ' open' : total ? ' done' : ' closed') + (run.boss ? ' battle' : ''));
    spot.type = 'button';
    spot.style.left = PLACES[m].x + '%'; spot.style.top = PLACES[m].y + '%';
    spot.setAttribute('aria-label', m);
    spot.append(el('span', 'spot-icon', run.boss ? '⚔️' : (pend || total || known) ? PLACES[m].icon : '❔'));
    if (pend) spot.append(el('span', 'spot-badge', String(pend)));
    else if (total) spot.append(el('span', 'spot-badge ok', '✓'));
    if (pend && !known && !preview) { spot.classList.add('new-place'); s.discovered.push(m); }
    spot.addEventListener('click', () => {
      sfx.unlock();
      if (!pendingIn(run, filt(m)).length) {
        sfx.boing(); spot.classList.remove('wiggle'); void spot.offsetWidth; spot.classList.add('wiggle');
        // point at the places that still have tasks, so a finished place never feels like a dead end
        box.querySelectorAll('.spot.open').forEach((o) => { o.classList.remove('nudge'); void o.offsetWidth; o.classList.add('nudge'); });
        if (A.idle()) { if (!total && A.has('M3')) A.playSlot('M3'); else if (A.has('M2')) A.playSlot('M2'); }
        return;
      }
      A.stop(); sfx.step();
      run.pos = { x: PLACES[m].x, y: PLACES[m].y + 6 };
      avatar.style.left = run.pos.x + '%'; avatar.style.top = run.pos.y + '%';
      avatar.classList.add('walking');
      setTimeout(() => sessionScreen(run, preview, { indices: pendingIn(run, filt(m)), mission: run.boss ? null : m }), 900);
    });
    box.append(spot);
  }
  box.append(avatar);
  const gear = button('gear-btn', preview ? '✕' : '⚙', preview ? 'חזרה' : 'אזור הורים', () => { A.stop(); preview ? openParent(app) : openParent(app); });
  const album = button('round-btn album-btn', '📖', 'האלבום', () => { sfx.unlock(); sfx.tap(); showAlbum(); });
  const count = el('div', 'reward-count');
  count.append(el('span', '', String(s.rewards.length)), el('span', 'icon', '✦'));
  const left = pendingIn(run).length;
  const prog = el('div', 'explore-progress');
  const missionsAll = new Set(run.steps.map((st) => missionOf(st))).size;
  const missionsLeft = new Set(pendingIn(run).map((i) => missionOf(run.steps[i]))).size;
  prog.append(el('span', '', '🗺️'), el('span', 'prog-dots', '●'.repeat(Math.max(0, missionsAll - missionsLeft)) + '○'.repeat(missionsLeft)));
  screen.append(box, gear, count, album, prog);
  $('#root').replaceChildren(screen);
  if (!preview) persist();
  if (!left) return; // nothing left: finale runs from the last mission

  // spoken arrival: story opening once, forest welcome once, then "where to?"
  if (!run.opened) {
    run.opened = true;
    (async () => {
      if ((preview || !s.storySeen) && A.has('S1') && !run.boss) {
        const layer = el('div', 'overlay-stage');
        screen.append(layer);
        await storyOpening(layer);
        layer.remove();
        if (!preview) { s.storySeen = true; persist(); }
      } else if (run.review) {
        if (A.has('Y2')) await A.playSlot('Y2');
        return;
      } else if (run.boss) {
        // battle: straight into the fight
      } else if (runStage(run) >= 4 && !s.beachSeen && A.has('O1')) {
        await A.playSlot('O1');
        if (!preview) { s.beachSeen = true; persist(); }
      } else if (runStage(run) >= 3 && !s.caveSeen && A.has('V1')) {
        await A.playSlot('V1');
        if (!preview) { s.caveSeen = true; persist(); }
      } else if (runStage(run) >= 2 && !s.forestSeen && A.has('M1')) {
        await A.playSlot('M1');
        if (!preview) { s.forestSeen = true; persist(); }
      } else if (A.has('S8')) {
        await A.playSlot('S8');
      }
      if (A.has('M2') && document.contains(screen)) A.playSlot('M2');
    })();
  }
}

function sessionScreen(run, preview, { indices, mission }) {
  const root = $('#root');
  const theme = app.state.profile.theme;
  const screen = el('section', 'session ' + (mission ? 'mission-' + mission : 'bg-' + theme));
  if (preview) screen.append(el('div', 'preview-banner', 'תצוגה מקדימה למבוגר · לא נשמר'));
  const top = el('div', 'session-top');
  const exit = button('round-btn exit-btn', '✕', 'חזרה למפה', () => { app.audio.stop(); explorer(run); });
  const track = el('div', 'track');
  const rail = el('div', 'rail');
  const fill = el('div', 'rail-fill');
  const walker = el('div', 'track-walker');
  walker.innerHTML = guideSvg('idle');
  const goal = el('div', 'track-goal', '🎁');
  rail.append(fill);
  track.append(rail, walker, goal);
  const streakEl = el('div', 'streak');
  streakEl.hidden = true;
  top.append(exit, track, streakEl);
  const stage = el('div', 'stage');
  const dock = el('div', 'dock');
  const guide = el('div', 'guide-mini');
  guide.innerHTML = guideSvg('idle');
  const speaker = button('round-btn speaker-btn', '🔊', 'שמע שוב', () => { sfx.tap(); replay(); });
  const hint = button('round-btn hint-btn', '💡', 'רמז', () => { sfx.tap(); hintFn && hintFn(); });
  dock.append(guide, speaker, hint);
  screen.append(top, stage, dock);
  root.replaceChildren(screen);

  let hintFn = null;
  let replay = () => {};
  let lead = [];
  let streak = 0;
  let rightTurn = 0;
  const introduced = new Set();
  const A = app.audio;
  const who = preview ? run.learner : app.state.learner;
  const shipBoss = run.boss && isStage(4, who) && A.has('I1');
  const caveBoss = run.boss && !shipBoss && isStage(3, who) && A.has('W1');
  const forestBoss = run.boss && !caveBoss && isStage2(who) && A.has('J1');
  const B = shipBoss ? { start: ['I1', 'I2'], hit: 'I3', miss: 'I4', end: ['I5', 'I6'] }
    : caveBoss ? { start: ['W1', 'W2'], hit: 'W3', miss: 'W4', end: ['W5', 'W6'] }
    : forestBoss ? { start: ['J1', 'J2'], hit: 'J3', miss: 'J4', end: ['J5', 'J6'] } : { start: ['K1', 'K2'], hit: 'K3', miss: 'K4', end: ['K5', 'K6'] };
  run.bossSlots = B;
  let castle = null;
  if (run.boss) {
    screen.classList.add('boss');
    if (forestBoss) screen.classList.add('forest-boss');
    if (caveBoss) screen.classList.add('cave-boss');
    if (shipBoss) screen.classList.add('ship-boss');
    castle = el('div', 'castle');
    const parts = indices.filter((i) => run.steps[i].type !== 'intro').length || 6;
    for (let i = 0; i < parts; i++) castle.append(el('span', 'brick', shipBoss ? (i % 3 === 1 ? '🏴\u200d☠️' : '⛵') : caveBoss ? '🔥' : forestBoss ? (i % 3 === 1 ? '🛖' : '🪜') : (i % 3 === 1 ? '🏰' : '🧱')));
    const wiz = el('div', 'boss-wizard');
    wiz.innerHTML = wizardSvg('smug');
    castle.append(wiz);
    top.after(castle);
  }
  // Spoken reaction for this game: a recorded story take if there is one.
  const react = (template) => (kind) => {
    const slot = run.boss ? (kind === 'right' ? B.hit : kind === 'wrong' ? B.miss : null)
      : mission ? firstSlot(MISSION_REACT[mission]?.[kind]) : REACT[template]?.[kind];
    if (!slot || !A.has(slot)) return null;
    if (kind === 'right' && !run.boss && rightTurn++ % 2 === 1) return null; // alternate with the short "נכון!"
    const id = A.pick(slot);
    if (run.boss && kind === 'right') hitCastle();
    return { id, done: A.play(id) };
  };
  function hitCastle() {
    if (!castle) return;
    const brick = castle.querySelector('.brick:not(.fallen)');
    sfx.wave();
    castle.classList.remove('wave'); void castle.offsetWidth; castle.classList.add('wave');
    if (brick) brick.classList.add('fallen');
    castle.querySelector('.boss-wizard').innerHTML = wizardSvg('wet');
  }
  const firstPlay = (clips) => { const l = lead; lead = []; return app.audio.sequence([...l, ...clips]); };
  const setMood = (m) => { guide.innerHTML = guideSvg(m); if (m !== 'idle') setTimeout(() => (guide.innerHTML = guideSvg('idle')), 1600); };
  const launchPoint = () => centerOf(guide);
  const onResult = (firstTry) => {
    if (!firstTry) { streak = 0; streakEl.hidden = true; return; }
    streak++;
    if (streak >= 3) {
      streakEl.hidden = false;
      streakEl.textContent = '🔥 ' + streak;
      streakEl.classList.remove('pop'); void streakEl.offsetWidth; streakEl.classList.add('pop');
      if (streak === 3 || streak % 5 === 0) { sfx.combo(); confetti({ y: innerHeight * 0.35, count: 50 }); }
      // the wizard grumbles only if nothing else is speaking, so he never cuts off an instruction
      const grumble = (slot) => { if (A.has(slot)) setTimeout(() => { if (A.idle() && !document.querySelector('.bubble, .bonus')) A.playSlot(slot); }, 2600); };
      if (streak === 3) grumble('X1');
      if (streak === 5) grumble('X2');
    }
  };
  const learner = preview ? run.learner : app.state.learner;

  let k = 0;
  function moveTrack() {
    const frac = indices.length ? Math.min(1, k / indices.length) : 0;
    fill.style.width = (frac * 100) + '%';
    walker.style.insetInlineStart = `calc(${frac * 100}% - ${frac * 34}px)`;
  }

  async function next() {
    hintFn = null;
    moveTrack();
    if (k >= indices.length) {
      if (run.done.every(Boolean)) {
        await bonusRound(stage, run, learner, () => replay, (r) => (replay = r));
        await sessionEnding(stage, run);
        return finish(run, preview);
      }
      // place done: back to the map
      confetti({ count: 50 }); sfx.combo();
      if (A.has('M16')) await A.playSlot('M16'); else await new Promise((r) => setTimeout(r, 900));
      return explorer(run);
    }
    const step = run.steps[indices[k]];
    if (k === 0 && run.boss && !run.bossOpened) { run.bossOpened = true; lead = B.start.map((sl) => A.has(sl) ? A.pick(sl) : null).filter(Boolean); }
    if (step.type === 'intro') return intro(step);
    exercise(step);
  }

  function advance() { run.done[indices[k]] = true; k++; if (!preview) persist(); sfx.step(); next(); }

  function intro(step) {
    hint.disabled = true;
    const skill = app.curriculum.skills.find((x) => x.id === step.skillId);
    const box = el('div', 'intro');
    const clips = [];
    if (skill.intro === 'letter') {
      const item = app.items.find((i) => i.kind === 'letter' && i.targetSkillIds[0] === skill.id);
      const frame = el('div', 'intro-frame');
      const big = button('intro-letter', item.pointedText, 'שמע', () => { sfx.pop(); burst(big, '✦', 6); app.audio.sequence([app.audio.guideId('thisLetter'), item.audioAssetId]); });
      big.lang = 'he';
      frame.append(el('div', 'intro-rays'), big);
      box.append(frame);
      clips.push(app.audio.guideId('thisLetter'), item.audioAssetId);
    } else {
      const list = app.items.filter((i) => i.targetSkillIds.includes(skill.id) && app.audio.ok(i.audioAssetId)
        && i.prerequisiteSkillIds.every((p) => p === skill.id || learner.skills[p]?.introduced)).slice(0, skill.intro === 'vowel' ? 5 : 3);
      const row = el('div', 'intro-row');
      list.forEach((i, k) => {
        const b = button('intro-item', '', 'שמע', () => { sfx.pop(); b.classList.remove('lit'); void b.offsetWidth; b.classList.add('lit'); app.audio.play(i.audioAssetId); });
        b.style.animationDelay = (k * 0.12) + 's';
        const t = el('span', 'intro-text', i.pointedText); t.lang = 'he';
        b.append(t);
        if (i.picture) b.append(el('span', 'intro-pic', i.picture));
        row.append(b);
        clips.push(i.audioAssetId);
      });
      box.append(row);
    }
    const go = button('next-btn', '←', 'הבא', () => { app.audio.stop(); markIntroduced(learner, skill.id, Date.now()); advance(); });
    box.append(go);
    if (app.state.profile.ageBand === '8-11') {
      box.append(button('skip-btn', '⏭ כבר יודע', 'דלג', () => { app.audio.stop(); markIntroduced(learner, skill.id, Date.now()); advance(); }));
    }
    stage.replaceChildren(box);
    replay = () => app.audio.sequence(clips);
    firstPlay(clips);
  }

  function exercise(step) {
    hint.disabled = false;
    const item = app.items.find((i) => i.id === step.itemId);
    const tpl = TEMPLATES[step.template];
    // the runner says what to do once, then the gates just keep coming
    const instr = step.template === 'runner' && run.saidIntro?.runnerInstr ? null : app.audio.guideId(instructionKey(step.template));
    if (step.template === 'runner') run.saidIntro = { ...run.saidIntro, runnerInstr: true };
    const promptClips = [instr, ...tpl.promptIds(item)].filter(Boolean);
    replay = () => app.audio.sequence(promptClips);
    const introSlot = !run.boss && (mission ? firstSlot(MISSION_REACT[mission]?.intro) : REACT[step.template]?.intro);
    let firstClips = promptClips;
    const introKey = mission || step.template;
    if (introSlot && !run.saidIntro?.[introKey] && A.has(introSlot)) { run.saidIntro = { ...run.saidIntro, [introKey]: true }; firstClips = [A.pick(introSlot), ...promptClips]; }
    const box = el('div', 'exercise t-' + step.template);
    stage.replaceChildren(box);
    let done = false;
    tpl.render(box, {
      audio: app.audio, item, items: app.items, learner, template: step.template, theme,
      ageBand: app.state.profile.ageBand, seed: stepSeed(run.id, indices[k], item.id), mission, store: app.state,
      replay: () => replay(), setMood, onHint: (fn) => (hintFn = fn), launchPoint, onResult, react: react(step.template),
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
    firstPlay(firstClips);
  }

  next();
}

// First session: the wizard sneezes the letters off the island.
async function storyOpening(stage) {
  const A = app.audio;
  const box = el('div', 'cutscene');
  const sodi = el('div', 'cs-sodi'); sodi.innerHTML = guideSvg('happy');
  const wiz = el('div', 'cs-wizard'); wiz.innerHTML = wizardSvg('smug'); wiz.hidden = true;
  const skip = button('round-btn cs-skip', '⏭', 'דלג', () => { skipped = true; A.stop(); });
  let skipped = false;
  box.append(wiz, sodi, skip);
  stage.replaceChildren(box);
  const say = async (slot, before) => { if (skipped || !A.has(slot)) return; before?.(); await A.play(A.pick(slot)); };
  await say('S1');
  await say('S2', () => { wiz.hidden = false; wiz.classList.add('poof'); sfx.whoosh(); });
  if (!skipped) {
    wiz.innerHTML = wizardSvg('sneeze'); sfx.boing();
    const letters = 'אבגדהוזחטיכלמנסעפצקרשת';
    for (let i = 0; i < 18; i++) {
      const c = el('span', 'cs-letter', letters[(i * 7) % letters.length]);
      c.style.setProperty('--dx', ((i * 53) % 200 - 100) + 'vw'); c.style.setProperty('--dy', (-((i * 37) % 60) - 20) + 'vh');
      c.style.animationDelay = (i * 0.03) + 's';
      box.append(c);
    }
  }
  await say('S3');
  await say('S4', () => { wiz.innerHTML = wizardSvg('smug'); });
  await say('S5', () => { wiz.classList.add('flee'); });
}

// End of a session: the wizard comes back to grumble (or loses the battle).
async function sessionEnding(stage, run) {
  const A = app.audio;
  const lines = run.boss ? (run.bossSlots?.end || ['K5', 'K6']) : ['S6', 'S7'];
  if (!lines.some((l) => A.has(l))) return;
  const box = el('div', 'cutscene ending');
  const wiz = el('div', 'cs-wizard'); wiz.innerHTML = wizardSvg(run.boss ? 'wet' : 'angry');
  const sodi = el('div', 'cs-sodi'); sodi.innerHTML = guideSvg('happy');
  box.append(wiz, sodi);
  stage.replaceChildren(box);
  if (run.boss) { confetti({ count: 90 }); sfx.fanfare(); }
  for (const l of lines) if (A.has(l)) await A.play(A.pick(l));
}

// Bonus bubbles: pop the letter you hear. Pure fun at the end of a session; not recorded as evidence.
function bonusRound(stage, run, learner, getReplay, setReplay) {
  const letters = app.items.filter((i) => i.kind === 'letter' && learner.skills[i.targetSkillIds[0]]?.introduced && app.audio.ok(i.audioAssetId));
  const instr = app.audio.guideId('tapLetter');
  if (!letters.length || !app.audio.ok(instr)) return Promise.resolve();
  const objLetter = letters.find((i) => (run.plan.objectives || []).includes(i.targetSkillIds[0]));
  const target = objLetter || letters[(app.state.rewards.length) % letters.length];
  const others = app.items.filter((i) => i.kind === 'letter' && i.id !== target.id);
  const young = app.state.profile.ageBand === '5-7';
  if (!young && (app.state.sessions || []).length % 3 !== 0) return Promise.resolve();
  return new Promise((resolve) => {
    const box = el('div', 'bonus');
    const score = el('div', 'bonus-score', '0');
    const timer = el('div', 'bonus-timer');
    const timerFill = el('div');
    timer.append(timerFill);
    const field = el('div', 'bonus-field');
    box.append(timer, score, field);
    let finished = false, n = 0, spawned = 0, over = false;
    const end = () => { if (finished) return; finished = true; over = true; app.audio.stop(); resolve(); };
    box.append(button('skip-btn bonus-skip', '⏭', 'דלג', () => { sfx.tap(); field.replaceChildren(); end(); }));
    stage.replaceChildren(box);
    const clips = [instr, target.audioAssetId];
    setReplay(() => app.audio.sequence(clips));
    const opening = app.audio.has('X3') ? [app.audio.pick('X3'), ...clips] : clips;
    const total = young ? 14 : 18;
    const ms = 16000;
    timerFill.animate([{ width: '100%' }, { width: '0%' }], { duration: ms + 1500, fill: 'forwards' });
    app.audio.sequence(opening).then(() => {
      if (finished) return;
      const spawn = setInterval(() => {
        if (over || spawned >= total) return clearInterval(spawn);
        const isTarget = spawned % 5 === 0 || spawned % 5 === 3;
        const it = isTarget ? target : others[(spawned * 7) % others.length];
        spawned++;
        const b = el('button', 'bubble', it.pointedText);
        b.type = 'button'; b.lang = 'he';
        b.style.insetInlineStart = (8 + ((spawned * 37) % 76)) + '%';
        b.style.animationDuration = (young ? 6.5 : 5) + 's';
        b.addEventListener('click', () => {
          if (b.classList.contains('popped')) return;
          if (it === target) {
            b.classList.add('popped'); sfx.pop(); burst(b, '✦', 6); n++; score.textContent = String(n);
            setTimeout(() => b.remove(), 250);
          } else { sfx.soft(); b.classList.add('wobble'); setTimeout(() => b.classList.remove('wobble'), 400); }
        });
        b.addEventListener('animationend', () => b.remove());
        field.append(b);
      }, young ? 900 : 750);
      setTimeout(() => {
        if (finished) return;
        over = true;
        field.replaceChildren();
        const res = el('div', 'bonus-result');
        res.append(el('div', 'bonus-stars', '⭐'.repeat(Math.min(5, Math.max(1, Math.ceil(n / 2))))));
        box.append(res);
        if (n) { sfx.combo(); confetti({ count: 40 }); }
        if (app.audio.has('X4')) app.audio.playSlot('X4').then(() => setTimeout(end, 300));
        else setTimeout(end, 1600);
      }, ms);
    });
  });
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
  const screen = el('section', 'reward bg-' + s.profile.theme);
  const chest = el('button', 'chest', '🎁');
  chest.type = 'button';
  const card = el('div', 'creature-card' + (creature.golden ? ' golden' : '') + ' theme-' + s.profile.theme);
  card.append(el('div', 'creature', creature.e), el('div', 'creature-home', AREAS[creature.area]));
  card.hidden = true;
  const back = button('next-btn', '🗺️', 'חזרה למפה', () => { app.audio.stop(); preview ? openParent(app) : home(); });
  back.hidden = true;
  screen.append(chest, card, back);
  root.replaceChildren(screen);
  let opened = false;
  const open = async () => {
    if (opened) return; opened = true;
    chest.classList.add('open'); sfx.whoosh();
    await new Promise((r) => setTimeout(r, 650));
    chest.hidden = true; card.hidden = false;
    sfx.fanfare(); confetti({ count: creature.golden ? 140 : 80, spread: 1.3 });
    const spoke = app.audio.has('S7') || app.audio.has('K6') || app.audio.has('J6') || app.audio.has('W6');
    await app.audio.sequence([app.audio.guideId('found'), app.audio.guideId('celebrate'), spoke ? null : app.audio.guideId('seeYou')]);
    back.hidden = false;
  };
  chest.addEventListener('click', open);
  if (app.audio.has('X5')) await app.audio.playSlot('X5'); else await app.audio.guide('done');
  chest.classList.add('shake-chest');
  setTimeout(open, 2500); // opens by itself if not tapped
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
