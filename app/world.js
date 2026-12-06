// Game world: the guide, the island map and the creature album. Original drawings, no third-party assets.

export const CREATURES = [
  { id: 'turtle', e: '🐢', area: 0 }, { id: 'crab', e: '🦀', area: 0 }, { id: 'octopus', e: '🐙', area: 0 },
  { id: 'dolphin', e: '🐬', area: 0, golden: true },
  { id: 'owl', e: '🦉', area: 1 }, { id: 'fox', e: '🦊', area: 1 }, { id: 'hedgehog', e: '🦔', area: 1 },
  { id: 'butterfly', e: '🦋', area: 1, golden: true },
  { id: 'bat', e: '🦇', area: 2 }, { id: 'lizard', e: '🦎', area: 2 }, { id: 'snail', e: '🐌', area: 2 },
  { id: 'dragon', e: '🐲', area: 2, golden: true },
];
export const AREAS = ['חוף', 'יער', 'מערה'];

// Predictable: one creature per completed session, in a fixed order. Every fourth is a golden one.
export function nextCreature(rewards) {
  return CREATURES[rewards.length % CREATURES.length];
}

export function guideSvg(mood = 'idle') {
  const mouth = mood === 'happy' ? 'M40 62 Q50 72 60 62' : mood === 'think' ? 'M42 65 L58 63' : 'M42 63 Q50 68 58 63';
  return `<svg viewBox="0 0 100 110" class="guide-svg guide-${mood}" aria-hidden="true">
  <ellipse cx="50" cy="104" rx="26" ry="5" fill="rgba(0,0,0,.18)"/>
  <path d="M50 10 C78 10 88 34 88 58 C88 86 72 100 50 100 C28 100 12 86 12 58 C12 34 22 10 50 10Z" fill="#2a9d8f"/>
  <path d="M50 10 C64 10 74 18 80 30 C66 24 34 24 20 30 C26 18 36 10 50 10Z" fill="#21867a"/>
  <path d="M30 14 L22 2 L38 10Z M70 14 L78 2 L62 10Z" fill="#21867a"/>
  <circle cx="36" cy="48" r="13" fill="#fff"/><circle cx="64" cy="48" r="13" fill="#fff"/>
  <circle cx="${mood === 'think' ? 40 : 38}" cy="50" r="6" fill="#18211f"/><circle cx="${mood === 'think' ? 68 : 66}" cy="50" r="6" fill="#18211f"/>
  <circle cx="40" cy="47" r="2" fill="#fff"/><circle cx="68" cy="47" r="2" fill="#fff"/>
  <path d="${mouth}" stroke="#18211f" stroke-width="3" fill="none" stroke-linecap="round"/>
  <ellipse cx="50" cy="84" rx="20" ry="11" fill="#7fd1c4"/>
  <g transform="translate(78 64)"><line x1="0" y1="0" x2="10" y2="-8" stroke="#6b4f2a" stroke-width="3"/>
  <rect x="6" y="-8" width="12" height="15" rx="3" fill="#e9b949"/><circle cx="12" cy="0" r="3" fill="#fff6cf"/></g>
</svg>`;
}

// Twelve stations across three areas; `done` stations are lit.
const SPOTS = [
  [[300, 488], [232, 500], [362, 432], [270, 412]],
  [[60, 352], [200, 352], [330, 322], [120, 318]],
  [[300, 120], [210, 62], [60, 190], [340, 40]],
];

export function mapSvg(done, older, owned = [], rewardsTotal = 0) {
  const pts = [[330, 470], [270, 440], [205, 455], [140, 420], [95, 360], [150, 315], [225, 300], [295, 270],
    [320, 205], [255, 165], [180, 150], [110, 120]];
  const pal = older
    ? { sea: '#1d4e5a', sand: '#c9b48a', forest: '#2f5d3a', cave: '#3a3346', path: '#e9d8a6' }
    : { sea: '#4fb3bf', sand: '#f2d49b', forest: '#5fa86b', cave: '#6f5f8c', path: '#fff3c4' };
  const path = pts.map((p, i) => (i ? 'L' : 'M') + p.join(' ')).join(' ');
  const stations = pts.map(([x, y], i) => {
    const lit = i < done;
    const here = i === Math.min(done, pts.length - 1);
    return `<g class="station${lit ? ' lit' : ''}${here ? ' here' : ''}">
      <circle cx="${x}" cy="${y}" r="${here ? 15 : 11}" fill="${lit ? '#e9b949' : 'rgba(255,255,255,.55)'}" stroke="${lit ? '#fff' : 'rgba(0,0,0,.25)'}" stroke-width="3"/>
      ${lit ? `<text x="${x}" y="${y + 5}" text-anchor="middle" font-size="13">✦</text>` : ''}</g>`;
  }).join('');
  return `<svg viewBox="0 0 400 520" class="map-svg" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
  <rect width="400" height="520" fill="${pal.sea}"/>
  <path d="M20 520 C40 430 120 380 200 390 C300 400 360 360 400 330 L400 520Z" fill="${pal.sand}"/>
  <path d="M0 400 C60 360 70 300 140 280 C220 260 300 300 400 250 L400 340 C340 370 290 400 200 390 C110 382 40 430 20 520 L0 520Z" fill="${pal.forest}"/>
  <path d="M0 0 L400 0 L400 250 C300 300 220 260 140 280 C70 300 60 360 0 400Z" fill="${pal.cave}"/>
  <g opacity=".35" fill="#fff"><circle cx="60" cy="60" r="2"/><circle cx="330" cy="90" r="1.5"/><circle cx="250" cy="40" r="2"/><circle cx="150" cy="80" r="1.5"/></g>
  <g fill="${older ? '#24472f' : '#3f8a4e'}"><path d="M60 330 l14 -30 l14 30z"/><path d="M330 300 l12 -26 l12 26z"/><path d="M250 330 l10 -22 l10 22z"/><path d="M110 380 l12 -26 l12 26z"/></g>
  <path d="M90 175 q30 -40 60 0 z" fill="${older ? '#221d2b' : '#4a3f60'}"/>
  <path d="${path}" stroke="${pal.path}" stroke-width="6" stroke-dasharray="2 12" stroke-linecap="round" fill="none"/>
  ${stations}
  <text x="350" y="505" font-size="26">🏝️</text><text x="30" y="300" font-size="24">🌳</text><text x="40" y="60" font-size="26">💎</text>
  ${creatureLayer(owned)}
  ${fogLayer(rewardsTotal)}
</svg>`;
}

function creatureLayer(owned) {
  const perArea = [0, 0, 0];
  return owned.map((c) => {
    const k = perArea[c.area]++ % 4;
    const [x, y] = SPOTS[c.area][k];
    return `<text class="map-creature" data-id="${c.id}" x="${x}" y="${y}" font-size="30" text-anchor="middle" style="animation-delay:${(k * 0.7).toFixed(1)}s">${c.e}</text>`;
  }).join('');
}

function fogLayer(rewards) {
  const forest = 'M0 400 C60 360 70 300 140 280 C220 260 300 300 400 250 L400 340 C340 370 290 400 200 390 C110 382 40 430 20 520 L0 520Z';
  const cave = 'M0 0 L400 0 L400 250 C300 300 220 260 140 280 C70 300 60 360 0 400Z';
  let out = '';
  if (rewards < 8) out += `<path d="${cave}" fill="#f4f1ea" opacity=".45"/><text x="200" y="150" font-size="44" text-anchor="middle" class="fog-cloud">☁️</text><text x="90" y="80" font-size="30" class="fog-cloud">☁️</text>`;
  if (rewards < 4) out += `<path d="${forest}" fill="#f4f1ea" opacity=".38"/><text x="250" y="345" font-size="40" class="fog-cloud">☁️</text><text x="70" y="390" font-size="30" class="fog-cloud">☁️</text>`;
  return out;
}
