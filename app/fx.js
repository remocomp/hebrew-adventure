// Visual effects: confetti, flying objects, small bursts. Respects reduced motion.

const reduced = () => window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export function confetti({ x = innerWidth / 2, y = innerHeight / 2, count = 60, spread = 1, colors } = {}) {
  if (reduced()) return;
  const c = document.createElement('canvas');
  c.className = 'fx-canvas';
  c.width = innerWidth * devicePixelRatio;
  c.height = innerHeight * devicePixelRatio;
  document.body.append(c);
  const g = c.getContext('2d');
  g.scale(devicePixelRatio, devicePixelRatio);
  const pal = colors || ['#e9b949', '#2a9d8f', '#d9573b', '#7fd1c4', '#ffffff', '#9b7ede'];
  const parts = Array.from({ length: count }, () => ({
    x, y, vx: (Math.random() - 0.5) * 12 * spread, vy: -Math.random() * 12 - 4,
    r: Math.random() * 6 + 4, a: Math.random() * 6, va: (Math.random() - 0.5) * 0.3,
    col: pal[Math.floor(Math.random() * pal.length)],
  }));
  let frame = 0;
  (function tick() {
    g.clearRect(0, 0, innerWidth, innerHeight);
    for (const p of parts) {
      p.vy += 0.35; p.x += p.vx; p.y += p.vy; p.a += p.va; p.vx *= 0.99;
      g.save(); g.translate(p.x, p.y); g.rotate(p.a); g.fillStyle = p.col;
      g.fillRect(-p.r / 2, -p.r / 4, p.r, p.r / 2); g.restore();
    }
    if (++frame < 110) requestAnimationFrame(tick); else c.remove();
  })();
}

export function centerOf(el) {
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}

// Flies an emoji from one point to another on an arc. Resolves when it lands.
export function fly(glyph, from, to, { duration = 520, spin = 0, arc = 120, size = 56, cls = '' } = {}) {
  const e = document.createElement('div');
  e.className = 'fx-fly ' + cls;
  e.textContent = glyph;
  e.style.fontSize = size + 'px';
  document.body.append(e);
  if (reduced()) { e.remove(); return Promise.resolve(); }
  const mid = { x: (from.x + to.x) / 2, y: Math.min(from.y, to.y) - arc };
  const kf = [0, 0.5, 1].map((t, i) => {
    const p = i === 0 ? from : i === 1 ? mid : to;
    return { transform: `translate(${p.x - size / 2}px, ${p.y - size / 2}px) rotate(${spin * t}deg) scale(${1 - 0.25 * t})` };
  });
  const anim = e.animate(kf, { duration, easing: 'cubic-bezier(.3,.6,.4,1)', fill: 'forwards' });
  return anim.finished.then(() => e).catch(() => e);
}

export function bounceBack(el, to) {
  const r = el.getBoundingClientRect();
  const anim = el.animate([
    { transform: el.style.transform || getComputedStyle(el).transform },
    { transform: `translate(${to.x - r.width / 2}px, ${to.y - r.height / 2}px) rotate(-200deg) scale(.6)`, opacity: 0 },
  ], { duration: 520, easing: 'ease-in', fill: 'forwards' });
  return anim.finished.then(() => el.remove()).catch(() => el.remove());
}

export function burst(el, glyph = '✦', n = 8) {
  if (reduced()) return;
  const { x, y } = centerOf(el);
  for (let i = 0; i < n; i++) {
    const s = document.createElement('div');
    s.className = 'fx-spark';
    s.textContent = glyph;
    document.body.append(s);
    const ang = (i / n) * Math.PI * 2;
    s.animate([
      { transform: `translate(${x}px, ${y}px) scale(.4)`, opacity: 1 },
      { transform: `translate(${x + Math.cos(ang) * 90}px, ${y + Math.sin(ang) * 90}px) scale(1.1)`, opacity: 0 },
    ], { duration: 650, easing: 'ease-out' }).finished.then(() => s.remove()).catch(() => s.remove());
  }
}
