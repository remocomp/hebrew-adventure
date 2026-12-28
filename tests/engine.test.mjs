import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  newLearner, applyKnownSkills, recordAttempt, skillState, planSession, eligibleItems,
  itemCountsBySkill, markIntroduced, CONFIG,
} from '../app/engine.js';

const curriculum = JSON.parse(readFileSync(new URL('../content/skills.json', import.meta.url), 'utf8'));
const { items } = JSON.parse(readFileSync(new URL('../content/items.json', import.meta.url), 'utf8'));
const counts = itemCountsBySkill(items);
const allAudio = () => true;
const H = 3600 * 1000;
const T0 = Date.UTC(2026, 11, 7, 17);

function attempt(learner, skillId, itemId, t, sessionId, { correct = true, hint = 0, revealed = false } = {}) {
  return recordAttempt(learner, {
    t, sessionId, itemId, skillIds: [skillId], template: 'x',
    correctFirst: correct && hint === 0, correctFinal: correct || revealed, hintMax: hint, revealed, retries: correct ? 0 : 1,
  }, counts);
}

test('beginner gets an early letter task first, with modeled intro', () => {
  const L = newLearner();
  const plan = planSession(L, curriculum, items, allAudio, T0);
  assert.equal(plan.objective, 'L_MEM');
  assert.deepEqual(plan.intros, ['L_MEM', 'L_LAMED']);
  assert.ok(plan.steps.length >= 6);
  for (let i = 1; i < plan.steps.length; i++) assert.notEqual(plan.steps[i].itemId, plan.steps[i - 1].itemId);
  assert.ok(plan.steps.every((s) => s.template === 'findLetter' || s.role !== 'objective'));
});

test('advanced reader is not reset to letters', () => {
  const L = newLearner();
  applyKnownSkills(L, [...curriculum.core, 'L_ALEF', 'D_CV_A', 'D_CV_I', 'D_CV_O', 'D_CV_U'], T0);
  const plan = planSession(L, curriculum, items, allAudio, T0 + H);
  assert.ok(!plan.objective.startsWith('L_'), `objective was ${plan.objective}`);
  assert.equal(plan.objective, 'D_SIMPLE_WORD');
  assert.ok(plan.steps.every((s) => s.role !== 'objective' || ['readMatch', 'builder'].includes(s.template)));
  assert.ok(new Set(plan.steps.map((s) => s.template)).size >= 2, 'at least two kinds of game');
});

test('answers given after the answer was revealed never make a skill mastered', () => {
  const L = newLearner();
  markIntroduced(L, 'L_MEM', T0);
  for (let i = 0; i < 12; i++) {
    attempt(L, 'L_MEM', 'letter-L_MEM', T0 + i * 25 * H, `s${i}`, { correct: false, revealed: true });
  }
  const st = skillState(L.skills.L_MEM, T0 + 13 * 25 * H, counts.L_MEM);
  assert.ok(!['provisional', 'confirmed', 'review_due'].includes(st), st);
});

test('answers after a hint count as support, not mastery', () => {
  const L = newLearner();
  for (let i = 0; i < 10; i++) attempt(L, 'D_CV_A', i % 2 ? 'syl-ma' : 'syl-la', T0 + i * H, `s${i % 3}`, { hint: 1 });
  assert.equal(skillState(L.skills.D_CV_A, T0 + 11 * H, counts.D_CV_A), 'emerging');
});

test('independent correct answers over two sessions reach provisional, then confirmed after retention', () => {
  const L = newLearner();
  attempt(L, 'D_CV_A', 'syl-ma', T0, 's1');
  attempt(L, 'D_CV_A', 'syl-la', T0 + 60e3, 's1');
  attempt(L, 'D_CV_A', 'syl-ba', T0 + 2 * H, 's2');
  attempt(L, 'D_CV_A', 'syl-da', T0 + 2 * H + 60e3, 's2');
  assert.equal(skillState(L.skills.D_CV_A, T0 + 3 * H, counts.D_CV_A), 'provisional');
  // one session only would not be enough
  const L2 = newLearner();
  for (let i = 0; i < 6; i++) attempt(L2, 'D_CV_A', `syl-${'mlbdsm'[i]}a`, T0 + i * 60e3, 's1');
  assert.equal(skillState(L2.skills.D_CV_A, T0 + H, counts.D_CV_A), 'practicing');
  // retention check a day later confirms
  attempt(L, 'D_CV_A', 'syl-sa', T0 + 26 * H, 's3');
  assert.equal(skillState(L.skills.D_CV_A, T0 + 27 * H, counts.D_CV_A), 'confirmed');
});

test('weak spelling does not block or lower reading', () => {
  const L = newLearner();
  applyKnownSkills(L, [...curriculum.core, 'L_ALEF', 'D_CV_A', 'D_CV_I', 'D_CV_O', 'D_CV_U'], T0);
  for (let i = 0; i < 8; i++) attempt(L, 'W_BUILD_WORD', 'word-E7', T0 + i * H, `s${i}`, { correct: false });
  for (let i = 0; i < 6; i++) attempt(L, 'D_SIMPLE_WORD', ['word-E7', 'word-E11', 'word-E13'][i % 3], T0 + i * H, `s${i % 2}`);
  assert.equal(skillState(L.skills.W_BUILD_WORD, T0 + 9 * H, counts.W_BUILD_WORD), 'emerging');
  assert.equal(skillState(L.skills.D_SIMPLE_WORD, T0 + 9 * H, counts.D_SIMPLE_WORD), 'provisional');
  const pool = eligibleItems(L, items, 'R_SENTENCE', allAudio);
  assert.ok(pool.length > 0, 'reading sentences stay available');
});

test('items whose recording is missing never appear, and the gap is reported', () => {
  const L = newLearner();
  const noLetterAudio = (id) => !id.startsWith('C');
  const plan = planSession(L, curriculum, items, noLetterAudio, T0);
  assert.ok(plan.steps.every((s) => !s.itemId.startsWith('letter-')));
  assert.ok(plan.gaps.some((g) => g.skillId === 'L_MEM' && g.reason === 'audio'));
});

test('unapproved content never reaches a session', () => {
  const L = newLearner();
  const drafts = items.map((it) => (it.id.startsWith('letter-') ? { ...it, reviewStatus: 'needs-parent-review' } : it));
  const plan = planSession(L, curriculum, drafts, allAudio, T0);
  assert.ok(plan.steps.every((s) => !s.itemId.startsWith('letter-')));
});

test('with no eligible content at all the plan is empty, not invented', () => {
  const L = newLearner();
  const plan = planSession(L, curriculum, items, () => false, T0);
  assert.equal(plan.steps.length, 0);
  assert.equal(plan.objective, null);
  assert.ok(plan.reason.length > 0);
});

test('mastered skills come back for review when due', () => {
  const L = newLearner();
  applyKnownSkills(L, ['L_MEM', 'L_LAMED'], T0);
  const plan = planSession(L, curriculum, items, allAudio, T0 + (CONFIG.reviewDays[0] + 0.1) * 24 * H);
  assert.ok(plan.due.includes('L_MEM'));
  assert.ok(plan.steps.some((s) => s.role === 'review'));
});

test('no item appears twice in a row and sessions have the configured length', () => {
  const L = newLearner();
  applyKnownSkills(L, [...curriculum.core, 'L_ALEF', 'D_CV_A', 'D_CV_I', 'D_CV_O', 'D_CV_U'], T0);
  const plan = planSession(L, curriculum, items, allAudio, T0 + H);
  assert.ok(plan.steps.length <= CONFIG.sessionLength && plan.steps.length >= 6, String(plan.steps.length));
  for (let i = 1; i < plan.steps.length; i++) assert.notEqual(plan.steps[i].itemId, plan.steps[i - 1].itemId);
});

test('stage is complete only when every playable skill is mastered', async () => {
  const { stageProgress } = await import('../app/engine.js');
  const L = newLearner();
  assert.equal(stageProgress(L, curriculum, items, allAudio, T0).complete, false);
  applyKnownSkills(L, curriculum.sequence, T0);
  const p = stageProgress(L, curriculum, items, allAudio, T0 + H);
  assert.equal(p.complete, true);
  assert.equal(p.mastered, p.total);
  // a skill that is only being practised keeps the stage open
  for (let i = 0; i < 5; i++) attempt(L, 'W_BUILD_WORD', 'word-E7', T0 + 2 * H + i, 'sx', { correct: false });
  assert.equal(stageProgress(L, curriculum, items, allAudio, T0 + 3 * H).complete, false);
});

test('a probe of the next new skill is added without a lesson', async () => {
  const L = newLearner();
  applyKnownSkills(L, ['L_MEM'], T0);
  const plan = planSession(L, curriculum, items, allAudio, T0 + H);
  const probe = plan.steps.find((s) => s.role === 'probe');
  assert.ok(probe, 'has a probe');
  assert.ok(!plan.intros.includes(probe.skillId), 'probe skill has no intro');
  assert.ok(!plan.objectives.includes(probe.skillId));
});

test('fast-track children skip letter lessons', async () => {
  const { isFastTrack } = await import('../app/engine.js');
  const L = newLearner();
  for (let i = 0; i < 12; i++) attempt(L, 'L_MEM', 'letter-L_MEM', T0 + i * 60e3, 's1');
  assert.equal(isFastTrack(L), true);
  const plan = planSession(L, curriculum, items, allAudio, T0 + H, { fastTrack: true });
  assert.ok(plan.intros.every((id) => !id.startsWith('L_')), plan.intros.join());
});

test('stage 2 stays closed until stage 1 is learned, and its words need their letters', () => {
  const L = newLearner();
  const plan = planSession(L, curriculum, items, allAudio, T0);
  assert.ok(plan.steps.every((s) => !items.find((i) => i.id === s.itemId).stage), 'no stage 2 items for a beginner');
  const kadur = items.find((i) => i.id === 'word2-G4');
  assert.ok(kadur.prerequisiteSkillIds.includes('L_KAF') && kadur.prerequisiteSkillIds.includes('D_CV_SET2'));
});

test('review-only sessions after a finished stage hold only due reviews', () => {
  const L = newLearner();
  applyKnownSkills(L, curriculum.sequence.filter((id) => curriculum.skills.find((s) => s.id === id).stage === 1), T0);
  const now = T0 + 2 * 24 * H;
  const plan = planSession(L, curriculum, items, allAudio, now, { reviewOnly: true, length: 5 });
  assert.ok(plan.steps.length >= 3 && plan.steps.length <= 5, String(plan.steps.length));
  assert.ok(plan.steps.every((s) => s.role === 'review'));
  assert.equal(plan.objective, null);
  const none = planSession(newLearner(), curriculum, items, allAudio, T0, { reviewOnly: true, length: 5 });
  assert.equal(none.steps.length, 0, 'nothing due, no review session');
});

test('skipAhead marks earlier stages (and letters) as known, and the plan moves on', async () => {
  const { readFileSync } = await import('node:fs');
  const cur = JSON.parse(readFileSync(new URL('../content/skills.json', import.meta.url)));
  const items = JSON.parse(readFileSync(new URL('../content/items.json', import.meta.url))).items;
  const eng = await import('../app/engine.js');
  const L = eng.newLearner();
  const n = eng.skipAhead(L, cur, { toStage: 3, allLetters: true }, Date.now());
  assert.ok(n > 30);
  const plan = eng.planSession(L, cur, items, () => true, Date.now(), { fastTrack: true });
  const stages = plan.objectives.map((id) => cur.skills.find((s) => s.id === id).stage);
  assert.ok(stages.length && stages.every((x) => x === 3), JSON.stringify(plan.objectives));
});
