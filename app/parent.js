// Adult-only screens: first setup, PIN gate, dashboard, backup. Children never need to read here.

import { hashPin, exportBackup, importBackup, save } from './store.js';
import { applyKnownSkills, skillState, metrics, domainSummary, skipAhead } from './engine.js';

const DOMAIN = { L: 'אותיות', V: 'ניקוד ופענוח הברות', D: 'קריאת מילים', W: 'כתיבה ואיות', R: 'קריאת משפטים', O: 'אוצר מילים בעל פה' };
const STATE_HE = { unassessed: 'לא נבדק', emerging: 'מתחיל', practicing: 'מתרגל', provisional: 'שולט (זמני)',
  confirmed: 'שולט (אושר בחזרה)', review_due: 'מחכה לחזרה' };

function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
function btn(cls, label, onClick) { const b = el('button', cls, label); b.type = 'button'; b.addEventListener('click', onClick); return b; }
const root = () => document.getElementById('root');

// ---------- first setup ----------
export function runSetup(app, onDone) {
  const draft = { nickname: '', gender: null, ageBand: null, theme: null, letters: new Set(), vowels: 'no', pin: '' };
  stepPin();

  function frame(title, sub) {
    const s = el('section', 'adult');
    s.append(el('h1', '', title));
    if (sub) s.append(el('p', 'muted', sub));
    root().replaceChildren(s);
    return s;
  }

  function stepPin() {
    const s = frame('הגדרה ראשונה למבוגר', 'כמה שאלות קצרות לפני שהילד מתחיל. הנתונים נשמרים רק בטאבלט הזה, אין חשבון ואין סנכרון.');
    const p1 = pinInput('קוד הורים (4 ספרות)');
    const p2 = pinInput('שוב, לאישור');
    const err = el('p', 'error');
    s.append(p1.wrap, p2.wrap, err, btn('primary', 'המשך', () => {
      if (!/^\d{4}$/.test(p1.input.value)) return (err.textContent = 'צריך 4 ספרות.');
      if (p1.input.value !== p2.input.value) return (err.textContent = 'הקודים לא זהים.');
      draft.pin = p1.input.value;
      stepChild();
    }));
    s.append(el('p', 'muted small', 'הקוד רק מפריד בין המשחק לאזור ההורים בטאבלט משותף. הוא לא אבטחה.'));
  }

  function stepChild() {
    const s = frame('על הילד', 'שם חיבה בלבד, בלי שם מלא.');
    const nick = el('input', 'field');
    nick.placeholder = 'שם חיבה'; nick.maxLength = 20;
    s.append(label('שם חיבה', nick));
    s.append(choice('פונים אליו/אליה', [['boy', 'בן'], ['girl', 'בת']], (v) => (draft.gender = v)));
    s.append(choice('גיל', [['5-7', '5 עד 7'], ['8-11', '8 עד 11']], (v) => (draft.ageBand = v)));
    s.append(choice('נושא אהוב', [['football', '⚽ כדורגל'], ['gymnastics', '🤸 התעמלות'], ['none', 'אחר']], (v) => (draft.theme = v)));
    const err = el('p', 'error');
    s.append(err, btn('primary', 'המשך', () => {
      draft.nickname = nick.value.trim();
      if (!draft.nickname || !draft.gender || !draft.ageBand || !draft.theme) return (err.textContent = 'חסר פרט.');
      stepKnown();
    }));
  }

  function stepKnown() {
    const s = frame('מה הוא כבר יודע', 'סמן רק אותיות שהילד מזהה בשם בביטחון, בלי להתבלבל. כל השאר המשחק ילמד ויבדוק בעצמו.');
    s.append(letterGrid(app, draft.letters));
    s.append(choice('קורא הברות עם ניקוד (כמו מָ, לִי)?', [['no', 'עדיין לא'], ['some', 'חלק מהתנועות'], ['yes', 'כן, ברוב התנועות']], (v) => (draft.vowels = v), 'no'));
    s.append(btn('primary', 'סיום', async () => {
      const st = app.state;
      st.profile = { nickname: draft.nickname, gender: draft.gender, ageBand: draft.ageBand, theme: draft.theme,
        pinHash: await hashPin(draft.pin), createdAt: Date.now() };
      applyKnownSkills(st.learner, knownSkillIds(draft.letters, draft.vowels), Date.now());
      st.knownAtSetup = { letters: [...draft.letters], vowels: draft.vowels };
      save(st);
      onDone();
    }));
  }
}

function knownSkillIds(letters, vowels) {
  const ids = [...letters];
  if (vowels === 'some') ids.push('D_CV_A');
  if (vowels === 'yes') ids.push('D_CV_A', 'D_CV_I', 'D_CV_O', 'D_CV_U', 'D_CV_E');
  return ids;
}

function pinInput(text) {
  const input = el('input', 'field pin');
  input.type = 'password'; input.inputMode = 'numeric'; input.maxLength = 4; input.autocomplete = 'off';
  return { wrap: label(text, input), input };
}
function label(text, control) { const l = el('label', 'lbl'); l.append(el('span', '', text), control); return l; }
function choice(title, options, onPick, initial) {
  const box = el('div', 'choice');
  box.append(el('span', 'choice-title', title));
  const row = el('div', 'choice-row');
  for (const [v, t] of options) {
    const b = btn('pill', t, () => { [...row.children].forEach((c) => c.classList.remove('on')); b.classList.add('on'); onPick(v); });
    if (v === initial) b.classList.add('on');
    row.append(b);
  }
  box.append(row);
  return box;
}
function letterGrid(app, set) {
  const grid = el('div', 'letter-grid');
  for (const it of app.items.filter((i) => i.kind === 'letter')) {
    const id = it.targetSkillIds[0];
    const b = btn('letter-toggle' + (set.has(id) ? ' on' : ''), it.pointedText, () => {
      set.has(id) ? set.delete(id) : set.add(id);
      b.classList.toggle('on');
    });
    b.lang = 'he';
    grid.append(b);
  }
  return grid;
}

// ---------- PIN gate ----------
export function openParent(app) {
  app.audio.stop();
  if (app.parentUnlockedAt && Date.now() - app.parentUnlockedAt < 5 * 60e3) return dashboard(app);
  const s = el('section', 'adult pin-gate');
  s.append(el('h1', '', 'אזור הורים'));
  const dots = el('div', 'pin-dots');
  const pad = el('div', 'pin-pad');
  let typed = '';
  const draw = () => { dots.textContent = '●'.repeat(typed.length) + '○'.repeat(4 - typed.length); };
  draw();
  const press = async (d) => {
    typed += d; draw();
    if (typed.length === 4) {
      if ((await hashPin(typed)) === app.state.profile.pinHash) { app.parentUnlockedAt = Date.now(); dashboard(app); }
      else { s.classList.add('shake'); setTimeout(() => s.classList.remove('shake'), 400); typed = ''; draw(); }
    }
  };
  for (const d of ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', '⌫']) {
    if (!d) { pad.append(el('span')); continue; }
    pad.append(btn('pin-key', d, () => (d === '⌫' ? ((typed = typed.slice(0, -1)), draw()) : press(d))));
  }
  s.append(dots, pad, btn('ghost', 'חזרה למשחק', () => import('./main.js').then((m) => m.home())));
  root().replaceChildren(s);
}

// ---------- dashboard ----------
async function dashboard(app) {
  const { home, makePlan, startSession, persist, stageStatus, sessionsToday } = await import('./main.js');
  const st = app.state;
  const now = Date.now();
  const s = el('section', 'adult dash');
  const head = el('div', 'dash-head');
  head.append(el('h1', '', `אזור הורים · ${st.profile.nickname}`), btn('primary', 'חזרה למשחק', () => { app.parentUnlockedAt = 0; home(); }));
  s.append(head);
  s.append(el('p', 'notice', 'ההתקדמות נשמרת רק בטאבלט הזה. אין סנכרון אוטומטי. כדאי לשמור גיבוי פעם בשבוע (למטה).'));

  // stage
  const stg = stageStatus();
  const stageCard = card(s, 'שלב נוכחי');
  if (stg.complete) {
    stageCard.append(el('p', '', `${st.profile.nickname} סיים את כל החומר של השלב (${stg.total} מיומנויות). המשחק נעול עד שיתווסף שלב חדש, כדי שלא יחזור על עצמו.`));
    stageCard.append(el('p', 'muted small', 'כשתקליט אצווה חדשה, המשחק ייפתח לבד. בינתיים אפשר לפתוח לתרגול חוזר; זה שומר על מה שנלמד, אבל עלול לשעמם.'));
    stageCard.append(btn(st.settings.allowReplay ? 'ghost' : 'primary', st.settings.allowReplay ? 'נעל שוב' : 'פתח לתרגול חוזר', () => {
      st.settings.allowReplay = !st.settings.allowReplay; persist(); dashboard(app);
    }));
  } else {
    stageCard.append(el('p', '', `${stg.mastered} מתוך ${stg.total} מיומנויות בשלב הזה נשלטות. כשכולן יישלטו, המשחק יינעל עד השלב הבא.`));
  }

  // skip ahead
  const skipCard = card(s, 'דילוג קדימה');
  skipCard.append(el('p', 'muted small', 'אם החומר קל מדי: מה שתסמן ייחשב כידוע. זה יחזור רק בחזרות קצרות מדי פעם, והמשחק יתקדם לחומר הבא. אי אפשר לבטל.'));
  const skipRow = el('div', 'choice-row');
  const skipOpts = [
    ['מכיר את כל האותיות', { allLetters: true }],
    ['קפוץ לשלב 2', { toStage: 2 }],
    ['קפוץ לשלב 3', { toStage: 3, allLetters: true }],
  ];
  for (const [label, opt] of skipOpts) {
    const b = btn('ghost', label, () => {
      if (!b.dataset.armed) { b.dataset.armed = '1'; b.textContent = label + ' · לחץ שוב לאישור'; return; }
      skipAhead(st.learner, app.curriculum, opt, Date.now());
      st.current = null; // the next session is planned from the new level
      persist(); dashboard(app);
    });
    skipRow.append(b);
  }
  skipCard.append(skipRow);

  // play time per day
  const cap = st.settings.dailyCap ?? 3;
  const capCard = card(s, 'סשנים ביום');
  capCard.append(el('p', 'muted small', `היום: ${sessionsToday()} סשנים. אחרי המכסה האי "הולך לישון" עד מחר. ריווח בין ימים עוזר לזכור, ושומר שהשלב לא ייגמר ביום אחד.`));
  const row = el('div', 'choice-row');
  for (const [v, t] of [[1, '1'], [2, '2'], [3, '3'], [4, '4'], [5, '5'], [0, 'בלי הגבלה']]) {
    const b = btn('pill' + (v === cap ? ' on' : ''), t, () => { st.settings.dailyCap = v; persist(); dashboard(app); });
    row.append(b);
  }
  capCard.append(row);

  // next plan
  const plan = makePlan(st.learner, (id) => app.audio.ok(id));
  const next = card(s, 'הסשן הבא ולמה');
  next.append(el('p', '', plan.reason));
  if (plan.steps.length) next.append(el('p', 'muted small', `${plan.intros.length ? 'הדגמה, ואז ' : ''}${plan.steps.length} תרגילים.`));

  // activity
  const week = st.attempts.filter((a) => now - a.t < 7 * 864e5);
  const act = card(s, 'פעילות ב־7 הימים האחרונים');
  const last = st.sessions[st.sessions.length - 1];
  act.append(table(['', ''], [
    ['סשנים שהושלמו (סה״כ)', String(st.sessions.length)],
    ['סשן אחרון', last ? new Date(last.end).toLocaleString('he-IL', { dateStyle: 'short', timeStyle: 'short' }) : 'עוד לא'],
    ['תרגילים השבוע', String(week.length)],
    ['נכון בניסיון ראשון, לבד', String(week.filter((a) => a.correctFirst).length)],
    ['נעזר ברמז', String(week.filter((a) => a.hintMax > 0 && !a.revealed).length)],
    ['התשובה נחשפה לו', String(week.filter((a) => a.revealed).length)],
  ], true));
  act.append(el('p', 'muted small', 'רק "נכון בניסיון ראשון, לבד" נחשב ראיה לשליטה. תשובה אחרי רמז נחשבת תרגול בעזרה. תשובה אחרי חשיפה היא תרגול בלבד. המשחק לא בודק קריאה בקול או שטף; את זה רק אתה יכול לראות.'));

  // progress by domain
  const prog = card(s, 'התקדמות לפי תחום');
  const sum = domainSummary(st.learner, app.curriculum, app.items, now);
  prog.append(table(['תחום', 'שולט', 'בתרגול', 'מסומן על ידך'], Object.entries(sum).map(([d, v]) =>
    [DOMAIN[d] || d, `${v.mastered}/${v.total}`, String(v.practicing), String(v.parent)])));
  const details = el('details', 'skills');
  details.append(el('summary', '', 'פירוט מיומנויות'));
  const rows = app.curriculum.sequence.map((id) => {
    const skill = app.curriculum.skills.find((x) => x.id === id);
    const sk = st.learner.skills[id];
    const state = skillState(sk, now, app.counts[id]);
    const m = sk ? metrics(sk) : null;
    const tag = sk?.parentEstimated ? ' · הערכת הורה' : '';
    return [skill.label, STATE_HE[state] + tag, m && m.n ? `${Math.round(m.accuracy * 100)}% מתוך ${m.n}` : '—'];
  });
  details.append(table(['מיומנות', 'מצב', 'לבד בניסיון ראשון'], rows));
  prog.append(details);

  // audio
  const aud = card(s, 'הקלטות');
  const required = Object.keys(app.audio.lines).filter((id) => !app.audio.lines[id].free && (!/^[AB]/.test(id) || isForChild(app, id)));
  const rep = app.audio.report(required);
  aud.append(table(['', ''], [
    ['מאושרות ומשמשות במשחק', String(rep.approved.length)],
    ['הוקלטו אבל עוד לא נבדקו (לא במשחק)', String(rep.unchecked.length)],
    ['חסרות', String(rep.missing.length)],
    ['הטקסט השתנה, צריך להקליט שוב', String(rep.stale.length)],
  ], true));
  if (rep.missing.length) aud.append(el('p', 'muted small', 'חסרות: ' + compress(rep.missing)));
  if (rep.unchecked.length) {
    const d = el('details');
    d.append(el('summary', '', 'האזנה להקלטות שלא נבדקו'));
    for (const id of rep.unchecked) {
      const row = el('div', 'clip-row');
      const t = el('span', 'clip-text', app.audio.lines[id].text); t.lang = 'he';
      row.append(btn('round-btn', '▶', () => { app.audio.preview = true; app.audio.play(id).then(() => (app.audio.preview = false)); }), el('span', 'clip-id', id), t);
      d.append(row);
    }
    d.append(el('p', 'muted small', 'אם קטע לא תואם לטקסט, כתוב ל־Claude את המספר שלו. קטעים תקינים יאושרו בעדכון הבא.'));
    aud.append(d);
  }
  const recLink = el('a', 'primary link-btn', 'למסך ההקלטה');
  recLink.href = 'record.html';
  aud.append(recLink);

  // try it
  const tryIt = card(s, 'לנסות בעצמך');
  tryIt.append(el('p', 'muted small', 'סשן לדוגמה עם כל ההקלטות הקיימות, כולל שלא נבדקו. איפה שחסרה הקלטה מופיע הטקסט על המסך. לא נשמר בהתקדמות של הילד.'));
  tryIt.append(btn('primary', 'התחל סשן לדוגמה', () => startSession({ preview: true })));

  // known skills
  const known = card(s, 'מה הילד כבר יודע');
  known.append(el('p', 'muted small', 'אותיות שתסמן כאן נחשבות "הערכת הורה": המשחק לא ילמד אותן מחדש, רק יחזור עליהן מדי פעם.'));
  const set = new Set(app.curriculum.skills.filter((x) => x.domain === 'L' && st.learner.skills[x.id]?.parentEstimated).map((x) => x.id));
  known.append(letterGrid(app, set));
  known.append(btn('primary', 'שמור', () => {
    applyKnownSkills(st.learner, [...set], Date.now());
    persist();
    dashboard(app);
  }));

  // weekly check
  const wk = card(s, 'בדיקה שבועית');
  wk.append(el('p', 'muted small', 'בשלב הבא: בדיקה של 5 דקות עם מילים ומשפט חדשים, שתשפיע על התרגול. עוד לא בנוי.'));

  // backup
  const bk = card(s, 'גיבוי');
  bk.append(el('p', 'muted small', st.lastBackupAt ? `גיבוי אחרון: ${new Date(st.lastBackupAt).toLocaleDateString('he-IL')}` : 'עוד לא נשמר גיבוי.'));
  const file = el('input'); file.type = 'file'; file.accept = 'application/json,.json'; file.hidden = true;
  const msg = el('p', 'muted small');
  file.addEventListener('change', async () => {
    try { app.state = await importBackup(file.files[0]); msg.textContent = 'הגיבוי שוחזר.'; dashboard(app); }
    catch (_) { msg.textContent = 'הקובץ הזה לא גיבוי של המשחק.'; }
  });
  bk.append(btn('primary', 'שמור גיבוי לקובץ', () => { const n = exportBackup(st); msg.textContent = `נשמר: ${n}`; }),
    btn('ghost', 'שחזר מגיבוי', () => file.click()), file, msg);

  document.getElementById('root').replaceChildren(s);
  window.scrollTo(0, 0);
}

function isForChild(app, id) {
  const l = app.audio.lines[id];
  if (!l.to || l.to === 'both') return true;
  return l.to === app.state.profile.gender;
}

function compress(ids) {
  const byFile = {};
  for (const id of ids) (byFile[id[0]] ||= []).push(Number(id.slice(1)));
  return Object.entries(byFile).map(([f, ns]) => `${f}: ${ns.length} שורות`).join(' · ');
}

function card(parent, title) {
  const c = el('div', 'card');
  c.append(el('h2', '', title));
  parent.append(c);
  return c;
}

function table(head, rows, noHead) {
  const t = el('table', 'tbl');
  if (!noHead) { const tr = el('tr'); head.forEach((h) => tr.append(el('th', '', h))); t.append(tr); }
  for (const r of rows) { const tr = el('tr'); r.forEach((c) => { const td = el('td', '', c); td.lang = 'he'; tr.append(td); }); t.append(tr); }
  return t;
}
