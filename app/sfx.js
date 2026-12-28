// Short game sounds made with Web Audio. No speech: words are only ever the recorded clips.

let ctx = null;
let muted = false;

function ac() {
  if (!ctx) {
    const C = window.AudioContext || window.webkitAudioContext;
    if (!C) return null;
    ctx = new C();
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

function tone({ f = 440, f2 = null, t = 0.12, type = 'sine', vol = 0.18, delay = 0, attack = 0.005 }) {
  const a = ac();
  if (!a || muted) return;
  const t0 = a.currentTime + delay;
  const o = a.createOscillator();
  const g = a.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f, t0);
  if (f2) o.frequency.exponentialRampToValueAtTime(f2, t0 + t);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(vol, t0 + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + t);
  o.connect(g).connect(a.destination);
  o.start(t0);
  o.stop(t0 + t + 0.02);
}

function noise({ t = 0.15, vol = 0.12, delay = 0, freq = 1200 }) {
  const a = ac();
  if (!a || muted) return;
  const len = Math.floor(a.sampleRate * t);
  const buf = a.createBuffer(1, len, a.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = a.createBufferSource();
  src.buffer = buf;
  const f = a.createBiquadFilter();
  f.type = 'bandpass'; f.frequency.value = freq;
  const g = a.createGain();
  g.gain.value = vol;
  src.connect(f).connect(g).connect(a.destination);
  src.start(a.currentTime + delay);
}

export const sfx = {
  unlock() { ac(); },
  set muted(v) { muted = v; },
  tap() { tone({ f: 660, t: 0.06, type: 'triangle', vol: 0.12 }); },
  pop() { tone({ f: 900, f2: 300, t: 0.12, type: 'sine', vol: 0.2 }); noise({ t: 0.05, vol: 0.06, freq: 3000 }); },
  whoosh() { noise({ t: 0.35, vol: 0.12, freq: 900 }); },
  kick() { tone({ f: 140, f2: 60, t: 0.12, type: 'sine', vol: 0.35 }); noise({ t: 0.06, vol: 0.1, freq: 2000 }); },
  boing() { tone({ f: 220, f2: 520, t: 0.25, type: 'triangle', vol: 0.16 }); },
  correct() { [523, 659, 784].forEach((f, i) => tone({ f, t: 0.18, type: 'triangle', vol: 0.16, delay: i * 0.08 })); },
  soft() { tone({ f: 330, f2: 260, t: 0.2, type: 'sine', vol: 0.12 }); },
  place() { tone({ f: 520, t: 0.08, type: 'square', vol: 0.06 }); tone({ f: 780, t: 0.08, type: 'triangle', vol: 0.1, delay: 0.05 }); },
  combo() { [523, 659, 784, 1047, 1319].forEach((f, i) => tone({ f, t: 0.14, type: 'triangle', vol: 0.15, delay: i * 0.06 })); },
  net() { noise({ t: 0.4, vol: 0.14, freq: 600 }); tone({ f: 200, f2: 120, t: 0.3, type: 'sine', vol: 0.12 }); },
  fanfare() {
    [[523, 0], [659, 0.12], [784, 0.24], [1047, 0.36], [784, 0.52], [1047, 0.64]]
      .forEach(([f, d]) => tone({ f, t: 0.22, type: 'triangle', vol: 0.17, delay: d }));
  },
  knock() { [0, 0.13].forEach((d) => { tone({ f: 180, f2: 90, t: 0.07, type: 'square', vol: 0.12, delay: d }); noise({ t: 0.04, vol: 0.1, delay: d, freq: 700 }); }); },
  chomp() { [0, 0.16, 0.32].forEach((d) => { noise({ t: 0.08, vol: 0.16, delay: d, freq: 500 }); tone({ f: 120, t: 0.06, type: 'sine', vol: 0.15, delay: d }); }); },
  spit() { noise({ t: 0.18, vol: 0.18, freq: 2500 }); tone({ f: 600, f2: 200, t: 0.2, type: 'sawtooth', vol: 0.05 }); },
  splash() { noise({ t: 0.6, vol: 0.2, freq: 400 }); tone({ f: 90, f2: 50, t: 0.4, type: 'sine', vol: 0.2 }); },
  wave() { noise({ t: 0.9, vol: 0.16, freq: 350 }); },
  crash() { noise({ t: 0.45, vol: 0.25, freq: 300 }); tone({ f: 160, f2: 40, t: 0.35, type: 'sawtooth', vol: 0.12 }); },
  dash() { tone({ f: 400, f2: 1200, t: 0.18, type: 'triangle', vol: 0.14 }); noise({ t: 0.15, vol: 0.06, freq: 4000 }); },
  step() { tone({ f: 300, t: 0.05, type: 'triangle', vol: 0.08 }); },
};
