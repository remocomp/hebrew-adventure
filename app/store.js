// Everything is saved on this tablet only (localStorage), with export and import for backup.

import { newLearner } from './engine.js';

const KEY = 'hebrew-adventure-v1';

export function blankState() {
  return {
    version: 1,
    profile: null,
    learner: newLearner(),
    attempts: [],
    sessions: [],
    current: null,
    rewards: [],
    settings: { preview: false },
    lastBackupAt: null,
  };
}

export function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return blankState();
    return { ...blankState(), ...JSON.parse(raw) };
  } catch (_) {
    return blankState();
  }
}

export function save(state) {
  try {
    if (state.attempts.length > 2000) state.attempts.splice(0, state.attempts.length - 2000);
    localStorage.setItem(KEY, JSON.stringify(state));
    return true;
  } catch (_) {
    return false;
  }
}

export async function askPersistence() {
  try { return await navigator.storage?.persist?.(); } catch (_) { return false; }
}

export function exportBackup(state) {
  const data = JSON.stringify({ app: 'hebrew-adventure', exportedAt: new Date().toISOString(), state }, null, 1);
  const name = `${(state.profile?.nickname || 'child').replace(/[^\p{L}\p{N}_-]+/gu, '_')}-backup-${new Date().toISOString().slice(0, 10)}.json`;
  const url = URL.createObjectURL(new Blob([data], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url; a.download = name; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  state.lastBackupAt = Date.now();
  save(state);
  return name;
}

export async function importBackup(file) {
  const parsed = JSON.parse(await file.text());
  if (parsed.app !== 'hebrew-adventure' || !parsed.state || !parsed.state.learner) throw new Error('not a backup');
  const state = { ...blankState(), ...parsed.state };
  save(state);
  return state;
}

export async function hashPin(pin) {
  const bytes = new TextEncoder().encode('ha-pin:' + pin);
  if (crypto?.subtle) {
    const d = await crypto.subtle.digest('SHA-256', bytes);
    return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  return String([...bytes].reduce((h, b) => (Math.imul(h ^ b, 16777619) >>> 0), 2166136261));
}
