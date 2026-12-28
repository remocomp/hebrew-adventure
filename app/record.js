import { clipStore, askPersistentStorage } from './clipstore.js';
import { makeZip } from './zip.js';
import { lineHash, flattenScript, firstOpenIndex, extFor, pickMime, assessTake, variantKeys, nextVariantKey } from './recordlogic.js';

const SCRIPT_URLS = ['batch1', 'story1', 'batch2', 'story2', 'batch3', 'story3', 'batch4', 'story4'].map((n) => `content/script/${n}.json`);
const TO_LABEL = { boy: 'לבן', girl: 'לבת', both: 'לשניהם' };
const MAX_MS = 15000;
const TAIL_MS = 300;

const $ = (id) => document.getElementById(id);
const state = {
  script: null,
  lines: [],
  index: 0,
  clips: new Map(),
  stream: null,
  ctx: null,
  analyser: null,
  recorder: null,
  recording: false,
  takeStart: 0,
  takePeak: 0,
  meterRaf: 0,
  autoStop: 0,
  audio: new Audio(),
  wakeLock: null,
};

function fatal(msg) {
  $('main').hidden = true;
  const f = $('fatal');
  f.textContent = msg;
  f.hidden = false;
}

async function init() {
  if (!window.isSecureContext || !navigator.mediaDevices || !window.MediaRecorder) {
    fatal('הדפדפן הזה לא מאפשר הקלטה. פתח את הקישור ב־Chrome בטלפון.');
    return;
  }
  try {
    const parts = await Promise.all(SCRIPT_URLS.map((u) => fetch(u, { cache: 'no-cache' }).then((r) => r.json())));
    state.script = {
      batch: parts.map((p) => p.batch).join('+'), version: parts[0].version,
      files: parts.flatMap((p) => p.files.map((f) => ({ ...f, free: !!(p.free || f.free) }))),
    };
  } catch (e) {
    fatal('לא הצלחתי לטעון את רשימת השורות. בדוק את החיבור לאינטרנט ונסה שוב.');
    return;
  }
  state.lines = flattenScript(state.script);
  for (const c of await clipStore.all()) state.clips.set(c.id, c);
  askPersistentStorage();

  $('batchLabel').textContent = 'שלבים 1 עד 4';
  state.index = firstOpenIndex(state.lines, state.clips, ['A', 'B', 'C', 'D', 'E', 'S', 'R', 'K', 'X', 'F', 'G', 'H', 'M', 'J', 'N', 'P', 'Q', 'U', 'V', 'W', 'Y']);
  buildTabs();
  bind();
  $('main').hidden = false;
  render();
}

function isDone(line) {
  const c = state.clips.get(line.id);
  return !!c && c.textHash === lineHash(line);
}
function isStale(line) {
  const c = state.clips.get(line.id);
  return !!c && c.textHash !== lineHash(line);
}

function buildTabs() {
  const tabs = $('tabs');
  tabs.replaceChildren();
  for (const f of state.script.files) {
    const b = document.createElement('button');
    b.type = 'button';
    b.dataset.file = f.id;
    b.addEventListener('click', () => {
      const lines = state.lines.filter((l) => l.fileId === f.id);
      const open = lines.find((l) => !isDone(l)) || lines[0];
      go(state.lines.indexOf(open));
    });
    tabs.append(b);
  }
}

function render() {
  const line = state.lines[state.index];
  const file = state.script.files.find((f) => f.id === line.fileId);
  const total = state.lines.length;
  const done = state.lines.filter(isDone).length;

  $('progressFill').style.width = `${(done / total) * 100}%`;
  $('progressText').textContent = `${done} מתוך ${total} שורות הוקלטו`;
  for (const b of $('tabs').children) {
    const lines = state.lines.filter((l) => l.fileId === b.dataset.file);
    const d = lines.filter(isDone).length;
    b.textContent = '';
    b.append(b.dataset.file);
    const s = document.createElement('span');
    s.className = 'count';
    s.textContent = `${d}/${lines.length}`;
    b.append(s);
    b.setAttribute('aria-current', String(b.dataset.file === line.fileId));
  }

  $('lineId').textContent = line.id;
  $('lineTo').textContent = line.free ? (line.who || file.title) : line.to ? TO_LABEL[line.to] : file.title;
  setOptional('lineMoment', line.free ? line.moment : '');
  $('freeLabel').hidden = !line.free;
  $('lineText').classList.toggle('idea', !!line.free);
  $('lineDone').hidden = !isDone(line);
  setOptional('fileIntro', line.posInFile === 0 ? file.intro : '');
  setOptional('showGlyph', line.show || '');
  $('lineText').textContent = line.show ? `להגיד: ${line.text}` : line.text;
  $('lineText').classList.toggle('small', !!line.show);
  setOptional('lineSay', line.say || '');
  setOptional('lineMeaning', line.meaning || '');
  setOptional('lineNote', line.note || '');
  $('staleNote').hidden = !isStale(line);

  $('afterRow').hidden = !state.clips.has(line.id);
  renderVariants(line);
  $('prevBtn').disabled = state.index === 0;
  if (!state.recording) setStatus(isDone(line) ? 'כבר הוקלט. אפשר להשמיע או להקליט שוב.' : '');

  const unsent = [...state.clips.values()].filter((c) => !c.sent).length;
  $('sendBtn').textContent = unsent ? `שמור ${unsent} הקלטות חדשות ושלח ל־Claude` : 'שמור את כל ההקלטות ושלח ל־Claude';
  $('sendText').textContent = state.clips.size
    ? `${state.clips.size} הקלטות בטלפון, ${unsent} מהן עוד לא נשלחו.`
    : 'עוד אין הקלטות לשליחה.';
  $('sendBtn').disabled = state.clips.size === 0;
}

function renderVariants(line) {
  const row = $('variantsRow');
  const keys = variantKeys(state.clips, line.id);
  row.hidden = !line.variants || !keys.length;
  if (row.hidden) return;
  const chips = $('variantChips');
  chips.replaceChildren();
  keys.forEach((k, i) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'vchip';
    b.textContent = `▶ ${i + 1}`;
    b.addEventListener('click', () => playBlob(state.clips.get(k).blob));
    chips.append(b);
    if (k !== line.id) {
      const x = document.createElement('button');
      x.type = 'button'; x.className = 'vdel'; x.textContent = '✕';
      x.setAttribute('aria-label', 'מחק גרסה ' + (i + 1));
      x.addEventListener('click', async () => { await clipStore.remove(k); state.clips.delete(k); render(); });
      chips.append(x);
    }
  });
  $('variantCount').textContent = `${keys.length} גרסאות. המשחק יחליף ביניהן.`;
}

function setOptional(id, text) {
  const el = $(id);
  el.textContent = text || '';
  el.hidden = !text;
}

function setStatus(text, bad = false) {
  const s = $('status');
  s.textContent = text;
  s.classList.toggle('bad', bad);
}

function go(i) {
  if (state.recording) return;
  state.audio.pause();
  state.index = Math.max(0, Math.min(state.lines.length - 1, i));
  render();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function bind() {
  $('recBtn').addEventListener('click', () => (state.recording ? stopTake() : startTake()));
  $('addVariantBtn').addEventListener('click', () => { if (!state.recording) startTake(true); });
  $('playBtn').addEventListener('click', () => playCurrent());
  $('nextBtn').addEventListener('click', () => go(state.index + 1));
  $('skipBtn').addEventListener('click', () => go(state.index + 1));
  $('prevBtn').addEventListener('click', () => go(state.index - 1));
  $('listBtn').addEventListener('click', openList);
  $('closeList').addEventListener('click', () => { $('listView').hidden = true; });
  $('sendBtn').addEventListener('click', exportClips);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { if (state.recording) stopTake(); releaseMic(); }
  });
}

async function ensureMic() {
  if (state.stream && state.stream.active) return true;
  try {
    state.stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 },
    });
  } catch (e) {
    setStatus('אין גישה למיקרופון. אשר גישה בהגדרות הדפדפן ונסה שוב.', true);
    return false;
  }
  state.ctx = state.ctx || new (window.AudioContext || window.webkitAudioContext)();
  if (state.ctx.state === 'suspended') await state.ctx.resume();
  const src = state.ctx.createMediaStreamSource(state.stream);
  state.analyser = state.ctx.createAnalyser();
  state.analyser.fftSize = 2048;
  src.connect(state.analyser);
  try { state.wakeLock = await navigator.wakeLock?.request('screen'); } catch (_) { /* optional */ }
  return true;
}

function releaseMic() {
  if (state.stream) state.stream.getTracks().forEach((t) => t.stop());
  state.stream = null;
  try { state.wakeLock?.release(); } catch (_) { /* ignore */ }
  state.wakeLock = null;
}

async function startTake(asVariant = false) {
  const line0 = state.lines[state.index];
  state.takeKey = asVariant ? nextVariantKey(state.clips, line0.id) : line0.id;
  state.audio.pause();
  $('recBtn').disabled = true;
  if (!(await ensureMic())) { $('recBtn').disabled = false; return; }
  const mime = pickMime((t) => MediaRecorder.isTypeSupported(t));
  const chunks = [];
  const rec = new MediaRecorder(state.stream, mime ? { mimeType: mime, audioBitsPerSecond: 96000 } : undefined);
  rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
  rec.onstop = () => finishTake(new Blob(chunks, { type: rec.mimeType || mime || 'audio/webm' }));
  state.recorder = rec;
  state.takePeak = 0;
  state.takeStart = performance.now();
  rec.start();
  state.recording = true;
  $('recBtn').disabled = false;
  $('recBtn').classList.add('recording');
  $('recLabel').textContent = 'עצור';
  $('recBtn').setAttribute('aria-label', 'עצור');
  $('afterRow').hidden = true;
  setStatus('מקליט… אמור את השורה ולחץ עצור.');
  meterLoop();
  state.autoStop = setTimeout(() => stopTake(), MAX_MS);
}

function meterLoop() {
  const buf = new Float32Array(state.analyser.fftSize);
  const tick = () => {
    state.analyser.getFloatTimeDomainData(buf);
    let peak = 0, sum = 0;
    for (const v of buf) { const a = Math.abs(v); if (a > peak) peak = a; sum += v * v; }
    const rms = Math.sqrt(sum / buf.length);
    if (peak > state.takePeak) state.takePeak = peak;
    const fill = $('meterFill');
    fill.style.width = `${Math.min(100, rms * 400)}%`;
    fill.classList.toggle('hot', peak > 0.97);
    if (state.recording) state.meterRaf = requestAnimationFrame(tick);
    else fill.style.width = '0';
  };
  tick();
}

function stopTake() {
  if (!state.recording) return;
  clearTimeout(state.autoStop);
  state.recording = false;
  $('recBtn').disabled = true;
  setTimeout(() => {
    cancelAnimationFrame(state.meterRaf);
    $('meterFill').style.width = '0';
    state.recorder.stop();
  }, TAIL_MS);
}

async function finishTake(blob) {
  const line = state.lines[state.index];
  const durationMs = Math.round(performance.now() - state.takeStart);
  $('recBtn').classList.remove('recording');
  $('recLabel').textContent = 'הקלט שוב';
  $('recBtn').setAttribute('aria-label', 'הקלט שוב');
  $('recBtn').disabled = false;

  const verdict = assessTake({ peak: state.takePeak, durationMs });
  const clip = {
    id: state.takeKey || line.id, slot: line.id, text: line.free ? 'free' : line.text, textHash: lineHash(line), blob, mime: blob.type,
    durationMs, peak: Number(state.takePeak.toFixed(3)), recordedAt: new Date().toISOString(), sent: false,
  };
  if (verdict.ok) {
    await clipStore.put(clip);
    state.clips.set(clip.id, clip);
  }
  render();
  if (verdict.ok) {
    setStatus(verdict.message || 'נשמר. האזן, ואם טוב לחץ "הבא".', !!verdict.message);
    $('afterRow').hidden = false;
    playBlob(blob);
  } else {
    setStatus(verdict.message, true);
  }
}

function playBlob(blob) {
  const url = URL.createObjectURL(blob);
  state.audio.src = url;
  state.audio.onended = () => URL.revokeObjectURL(url);
  state.audio.play().catch(() => {});
}

function playCurrent() {
  const c = state.clips.get(state.lines[state.index].id);
  if (c) playBlob(c.blob);
}

function openList() {
  const body = $('listBody');
  body.replaceChildren();
  for (const f of state.script.files) {
    const g = document.createElement('section');
    g.className = 'list-group';
    const h = document.createElement('h3');
    h.textContent = `${f.id} · ${f.title}`;
    const chips = document.createElement('div');
    chips.className = 'chips';
    for (const l of state.lines.filter((x) => x.fileId === f.id)) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip' + (isDone(l) ? ' done' : isStale(l) ? ' stale' : '');
      const small = document.createElement('small');
      small.textContent = l.id + (isDone(l) ? ' ✓' : '');
      small.dir = 'ltr';
      b.append(small, l.show || l.text.split(' ')[0]);
      b.addEventListener('click', () => { $('listView').hidden = true; go(state.lines.indexOf(l)); });
      chips.append(b);
    }
    g.append(h, chips);
    body.append(g);
  }
  $('listView').hidden = false;
}

async function exportClips() {
  const all = [...state.clips.values()];
  const pick = all.some((c) => !c.sent) ? all.filter((c) => !c.sent) : all;
  const clips = pick.sort((a, b) =>
    state.lines.findIndex((l) => l.id === (a.slot || a.id)) - state.lines.findIndex((l) => l.id === (b.slot || b.id)));
  if (!clips.length) return;
  $('sendBtn').disabled = true;
  const files = [];
  const manifest = {
    batch: state.script.batch, scriptVersion: state.script.version, exportedAt: new Date().toISOString(),
    device: navigator.userAgent, clips: [],
  };
  for (const c of clips) {
    const name = `${c.id}.${extFor(c.mime)}`;
    files.push({ name, data: new Uint8Array(await c.blob.arrayBuffer()) });
    manifest.clips.push({ id: c.id, slot: c.slot || c.id, file: name, text: c.text, mime: c.mime, durationMs: c.durationMs, peak: c.peak, recordedAt: c.recordedAt });
  }
  files.unshift({ name: 'manifest.json', data: new TextEncoder().encode(JSON.stringify(manifest, null, 1)) });
  const zip = makeZip(files);
  const stamp = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '');
  const fileName = `hebrew-recordings-batch${state.script.batch}-${stamp}.zip`;
  const blob = new Blob([zip], { type: 'application/zip' });

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = fileName;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);

  for (const c of clips) { c.sent = true; await clipStore.put(c); }
  render();
  setStatus(`הקובץ ${fileName} נשמר בהורדות. צרף אותו בצ׳אט עם Claude.`);
}

init();
