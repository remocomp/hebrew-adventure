// Adaptive engine: deterministic, explainable, configurable. No AI decides progression.
// Pure functions over plain data, so the rules can be unit tested in Node.

export const CONFIG = {
  recentWindow: 10,          // attempts considered for accuracy
  provisionalAccuracy: 0.8,  // pilot hypothesis, not a validated cutoff
  provisionalMinAttempts: 4,
  provisionalMinSessions: 2,
  advanceWindow: 5,          // move the objective on when 4 of the last 5 were independent and correct
  advanceMinCorrect: 4,
  retentionHours: 20,        // confirmed needs an independent correct this long after provisional
  reviewDays: [1, 3, 7, 14, 30],
  sessionLength: 10,
  split: { review: 0.2, objective: 0.6, application: 0.2 },
  maxRepeatsPerItem: 2,
  maxRepeatsLetter: 3,     // a letter has one item, so it repeats with different distractors
  maxNewSkills: 2,         // a second new skill only when the first has few items
};

const DAY = 24 * 3600 * 1000;
const MASTERED = new Set(['provisional', 'confirmed', 'review_due']);

export function emptySkill() {
  return { introduced: false, parentEstimated: false, attempts: [], provisionalAt: null,
    confirmedAt: null, reviewStep: 0, nextReview: null };
}

export function newLearner() {
  return { skills: {}, seenItems: {}, sessions: 0 };
}

function sk(learner, id) {
  if (!learner.skills[id]) learner.skills[id] = emptySkill();
  return learner.skills[id];
}

// Parent marks skills the child already has. Noted as parent-estimated, never as digital evidence.
export function applyKnownSkills(learner, skillIds, now) {
  for (const id of skillIds) {
    const s = sk(learner, id);
    s.introduced = true;
    s.parentEstimated = true;
    if (!s.provisionalAt) s.provisionalAt = now;
    if (!s.nextReview) s.nextReview = now + CONFIG.reviewDays[0] * DAY;
  }
}

// Parent skips ahead: every skill before the chosen stage (or every letter) counts as known.
export function skipAhead(learner, curriculum, { toStage = 0, allLetters = false }, now) {
  const ids = curriculum.skills.filter((s) => s.stage < toStage || (allLetters && s.domain === 'L')).map((s) => s.id);
  applyKnownSkills(learner, ids, now);
  return ids.length;
}

export function markIntroduced(learner, skillId, now) {
  const s = sk(learner, skillId);
  if (!s.introduced) { s.introduced = true; s.introducedAt = now; }
}

const isIndependentCorrect = (a) => a.correctFirst && a.hintMax === 0 && !a.revealed;

export function metrics(skill) {
  const recent = skill.attempts.slice(-CONFIG.recentWindow);
  const indep = recent.filter(isIndependentCorrect);
  return {
    n: recent.length,
    accuracy: recent.length ? indep.length / recent.length : 0,
    sessions: new Set(indep.map((a) => a.sessionId)).size,
    items: new Set(indep.map((a) => a.itemId)).size,
    assisted: recent.filter((a) => a.hintMax > 0 || a.revealed).length,
    revealed: recent.filter((a) => a.revealed).length,
    novelCorrect: indep.filter((a) => a.novel).length,
  };
}

// State of one skill now. itemCount = how many distinct items can measure it.
export function skillState(skill, now, itemCount = 2) {
  if (!skill) return 'unassessed';
  const m = metrics(skill);
  if (skill.parentEstimated && m.n < CONFIG.provisionalMinAttempts) {
    return skill.nextReview && now >= skill.nextReview ? 'review_due' : 'provisional';
  }
  if (m.n === 0) return 'unassessed';
  const needItems = Math.min(2, Math.max(1, itemCount));
  const meets = m.n >= CONFIG.provisionalMinAttempts && m.accuracy >= CONFIG.provisionalAccuracy
    && m.sessions >= CONFIG.provisionalMinSessions && m.items >= needItems;
  if (meets || (skill.provisionalAt && m.accuracy >= CONFIG.provisionalAccuracy)) {
    if (skill.nextReview && now >= skill.nextReview) return 'review_due';
    return skill.confirmedAt ? 'confirmed' : 'provisional';
  }
  return m.accuracy >= 0.5 ? 'practicing' : 'emerging';
}

// A child who gets most things right on the first try, alone, does not need a lesson before every new letter.
export function isFastTrack(learner) {
  const all = Object.values(learner.skills).flatMap((s) => s.attempts).sort((a, b) => a.t - b.t).slice(-15);
  return all.length >= 10 && all.filter(isIndependentCorrect).length / all.length >= 0.85;
}

export function readyToAdvance(skill) {
  const last = skill.attempts.slice(-CONFIG.advanceWindow);
  return last.length >= CONFIG.advanceWindow && last.filter(isIndependentCorrect).length >= CONFIG.advanceMinCorrect;
}

// attempt: { t, sessionId, itemId, skillIds, template, correctFirst, correctFinal, hintMax, revealed, retries }
export function recordAttempt(learner, attempt, itemCounts = {}) {
  const novel = !learner.seenItems[attempt.itemId];
  learner.seenItems[attempt.itemId] = (learner.seenItems[attempt.itemId] || 0) + 1;
  const rec = { ...attempt, novel };
  for (const id of attempt.skillIds) {
    const s = sk(learner, id);
    s.introduced = true;
    const before = skillState(s, attempt.t, itemCounts[id]);
    s.attempts.push(rec);
    if (s.attempts.length > 40) s.attempts.splice(0, s.attempts.length - 40);
    const after = skillState(s, attempt.t, itemCounts[id]);

    if (MASTERED.has(before)) {
      if (isIndependentCorrect(rec)) {
        if (s.provisionalAt && !s.confirmedAt && attempt.t - s.provisionalAt >= CONFIG.retentionHours * 3600 * 1000) {
          s.confirmedAt = attempt.t;
        }
        // counts as the review when it is due, or within half a day of being due
        if (before === 'review_due' || !s.nextReview || attempt.t >= s.nextReview - DAY / 2) {
          s.reviewStep = Math.min(s.reviewStep + 1, CONFIG.reviewDays.length - 1);
          s.nextReview = attempt.t + CONFIG.reviewDays[s.reviewStep] * DAY;
        }
      } else if (!rec.correctFinal || rec.revealed) {
        s.reviewStep = 0;
        s.nextReview = attempt.t + CONFIG.reviewDays[0] * DAY;
      }
    } else if (MASTERED.has(after) && !s.provisionalAt) {
      s.provisionalAt = attempt.t;
      s.reviewStep = 0;
      s.nextReview = attempt.t + CONFIG.reviewDays[0] * DAY;
    }
  }
  return rec;
}

// ---------- content eligibility ----------

export function itemAudioIds(item, template) {
  return [item.audioAssetId];
}

export function eligibleItems(learner, items, skillId, audioOk, opts = {}) {
  const ready = (id) => learner.skills[id] && learner.skills[id].introduced;
  return items.filter((it) =>
    it.reviewStatus === 'approved'
    && it.targetSkillIds.includes(skillId)
    && it.prerequisiteSkillIds.every(ready)
    && audioOk(it.audioAssetId)
    && (!opts.ageBand || !it.ageBands || it.ageBands.includes(opts.ageBand)));
}

const TEMPLATE_FITS = {
  findLetter: (id) => id.startsWith('L_'),
  syllable: (id) => id.startsWith('D_CV_'),
  readMatch: (id) => ['D_SIMPLE_WORD', 'D_WORD_2', 'D_WORD_3', 'D_WORD_4'].includes(id),
  builder: (id) => ['W_BUILD_WORD', 'W_BUILD_2', 'W_BUILD_3'].includes(id),
  sentencePick: (id) => ['R_SENTENCE', 'R_SENTENCE_2', 'R_SENTENCE_3', 'R_SENTENCE_4', 'R_PLAIN_SENT_4'].includes(id),
  arrange: (id) => ['W_ARRANGE_SENTENCE', 'W_ARRANGE_2', 'W_ARRANGE_3', 'W_ARRANGE_4'].includes(id),
  story: (id) => ['R_PASSAGE_3', 'R_PASSAGE_4', 'R_PLAIN_PASSAGE_4'].includes(id),
  penalty: (id) => id === 'R_COMMAND_4',
  command: (id) => id === 'R_DO_4',
};

export function templateFor(item, skillId, templateOk = () => true) {
  return item.templates.find((t) => TEMPLATE_FITS[t] && TEMPLATE_FITS[t](skillId) && templateOk(t));
}

export function itemCountsBySkill(items) {
  const c = {};
  for (const it of items) for (const s of it.targetSkillIds) c[s] = (c[s] || 0) + 1;
  return c;
}

// ---------- session planning ----------

// Rotates through a list deterministically (no randomness a child could read as luck).
function rotate(list, seed) {
  if (!list.length) return list;
  const k = seed % list.length;
  return list.slice(k).concat(list.slice(0, k));
}

export function planSession(learner, curriculum, items, audioOk, now, opts = {}) {
  const len = opts.length || CONFIG.sessionLength;
  const counts = itemCountsBySkill(items);
  const state = (id) => skillState(learner.skills[id], now, counts[id]);
  const skillById = Object.fromEntries(curriculum.skills.map((s) => [s.id, s]));
  const introduced = (id) => !!(learner.skills[id] && learner.skills[id].introduced);
  const prereqsMet = (s) => s.prereqs.every(introduced);
  const gaps = [];
  const seed = learner.sessions || 0;

  // 1. reviews due
  const due = curriculum.sequence.filter((id) => state(id) === 'review_due')
    .sort((a, b) => (learner.skills[a].nextReview || 0) - (learner.skills[b].nextReview || 0));

  // 2. objectives: first skill(s) in order that are not mastered and not ready to advance
  const objectives = [];
  const intros = [];
  let firstCount = 0;
  for (const id of curriculum.sequence) {
    if (opts.reviewOnly) break; // a review session after the stage is done: nothing new
    if (objectives.length >= (opts.fastTrack ? 3 : CONFIG.maxNewSkills)) break;
    const s = skillById[id];
    if (MASTERED.has(state(id))) continue;
    if (learner.skills[id] && readyToAdvance(learner.skills[id])) continue;
    if (!prereqsMet(s)) continue;
    // to introduce, the items that model it must have audio; after that, items must be eligible
    const candidates = items.filter((it) => it.reviewStatus === 'approved' && it.targetSkillIds.includes(id)
      && it.prerequisiteSkillIds.every((p) => p === id || introduced(p))
      && templateFor(it, id, opts.templateOk));
    const withAudio = candidates.filter((it) => audioOk(it.audioAssetId));
    if (!withAudio.length) { gaps.push({ skillId: id, reason: candidates.length ? 'audio' : 'content' }); continue; }
    // a second new skill: from another domain (a different kind of game), or when the first has little material
    if (!opts.fastTrack && objectives.length && skillById[objectives[0]].domain === s.domain && firstCount >= 3) continue;
    if (!introduced(id)) {
      if (s.intro && !opts.noIntro && !(opts.fastTrack && s.intro === 'letter')) intros.push(id);
      else markIntroduced(learner, id, now);
    }
    if (!objectives.length) firstCount = withAudio.length;
    objectives.push(id);
  }
  const objective = objectives[0] || null;

  // Items are filtered as if the objective were already introduced (the intro runs first).
  const ghost = JSON.parse(JSON.stringify(learner));
  for (const id of objectives) markIntroduced(ghost, id, now);
  const pool = (id) => eligibleItems(ghost, items, id, audioOk, opts);

  const steps = [];
  const used = {};
  const take = (skillId, n, role) => {
    // mixed order (deterministic per session) so one session is not all the same letter
    const h = (str) => { let x = 2166136261; for (let i = 0; i < str.length; i++) { x ^= str.charCodeAt(i); x = Math.imul(x, 16777619) >>> 0; } return x; };
    const list = pool(skillId).map((it) => [h(it.id + ':' + seed), it]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
    let added = 0;
    const maxRep = skillId.startsWith('L_') ? CONFIG.maxRepeatsLetter : CONFIG.maxRepeatsPerItem;
    for (let pass = 0; pass < maxRep && added < n; pass++) {
      for (const it of list) {
        if (added >= n) break;
        if ((used[it.id] || 0) > pass) continue;
        const template = templateFor(it, skillId, opts.templateOk);
        if (!template) continue;
        used[it.id] = (used[it.id] || 0) + 1;
        steps.push({ type: 'exercise', role, skillId, itemId: it.id, template });
        added++;
      }
    }
    return added;
  };

  const nReview = Math.round(len * CONFIG.split.review);
  const nObjective = Math.round(len * CONFIG.split.objective);
  let left = len;
  if (opts.reviewOnly) {
    for (let round = 0; round < 3 && left > 0; round++) for (const id of due) { if (left <= 0) break; left -= take(id, 1, 'review'); }
  } else {
    for (const id of due) { if (left <= len - nReview) break; left -= take(id, 1, 'review'); }
  }
  const objSlots = Math.min(left, nObjective + (nReview - (len - left)));
  objectives.forEach((id, k) => { left -= take(id, Math.ceil(objSlots / objectives.length), 'objective'); });

  // 3. application: other introduced, not yet mastered skills, then mastered ones for variety
  const others = curriculum.sequence.filter((id) => !objectives.includes(id) && introduced(id));
  const practicing = others.filter((id) => !MASTERED.has(state(id)));
  const rest = others.filter((id) => MASTERED.has(state(id)));
  const appl = opts.reviewOnly ? [] : [...practicing, ...rotate(rest, seed)];
  for (let round = 0; round < 2 && left > 0; round++) {
    for (const id of appl) { if (left <= 0) break; left -= take(id, 1, 'application'); }
  }
  for (const id of objectives) if (left > 0) left -= take(id, left, 'objective');

  // probe: one item from the next new skill, without a lesson first. A child who already knows it
  // gets independent evidence at once and moves on faster; one who does not just sees a harder item.
  const nextNew = curriculum.sequence.find((id) => !objectives.includes(id) && !introduced(id)
    && skillById[id].prereqs.every((p) => introduced(p) || objectives.includes(p)));
  if (nextNew && steps.length >= 4 && !opts.reviewOnly) {
    for (const id of objectives) markIntroduced(ghost, id, now);
    markIntroduced(ghost, nextNew, now);
    const cand = eligibleItems(ghost, items, nextNew, audioOk, opts).filter((it) => templateFor(it, nextNew, opts.templateOk));
    if (cand.length) {
      const it = cand[seed % cand.length];
      if (steps.length >= len) steps.pop();
      steps.splice(steps.length - 1, 0, { type: 'exercise', role: 'probe', skillId: nextNew, itemId: it.id, template: templateFor(it, nextNew, opts.templateOk) });
    }
  }

  // never two identical items in a row; mix templates
  interleave(steps);

  const plan = { objective, objectives, intros, steps, gaps, due };
  plan.reason = explain(plan, learner, skillById, state);
  plan.fallback = !objective;
  return plan;
}

function interleave(steps) {
  for (let i = 1; i < steps.length; i++) {
    const prev = steps[i - 1];
    if (steps[i].itemId === prev.itemId) {
      const j = steps.findIndex((s, k) => k > i && s.itemId !== prev.itemId);
      if (j > -1) [steps[i], steps[j]] = [steps[j], steps[i]];
    } else if (steps[i].template === prev.template) {
      const j = steps.findIndex((s, k) => k > i && s.template !== prev.template && s.itemId !== prev.itemId
        && (k + 1 >= steps.length || steps[k + 1].itemId !== steps[i].itemId));
      if (j > -1) [steps[i], steps[j]] = [steps[j], steps[i]];
    }
  }
}

function explain(plan, learner, skillById, state) {
  const label = (id) => (skillById[id] ? skillById[id].label : id);
  const parts = [];
  if (plan.objective) {
    const st = state(plan.objective);
    const why = plan.intros.includes(plan.objective) ? 'מיומנות חדשה, מתחילים בהדגמה'
      : st === 'emerging' ? 'עדיין יש הרבה טעויות, ממשיכים לתרגל'
      : st === 'practicing' ? 'בדרך לשליטה, עוד לא מספיק תשובות נכונות לבד'
      : 'ממשיכים';
    parts.push(`מטרה: ${plan.objectives.map(label).join(' + ')} (${why}).`);
  } else {
    parts.push('אין כרגע מיומנות חדשה שיש לה תוכן מוקלט, לכן התרגול חוזר על מה שכבר נלמד.');
  }
  if (plan.due.length) parts.push(`חזרה מתוזמנת: ${plan.due.map(label).join(', ')}.`);
  const audioGaps = plan.gaps.filter((g) => g.reason === 'audio');
  if (audioGaps.length) parts.push(`דילגתי על ${audioGaps.length} מיומנויות כי חסרות להן הקלטות.`);
  return parts.join(' ');
}

// Summary per domain for the parent dashboard.
export function domainSummary(learner, curriculum, items, now) {
  const counts = itemCountsBySkill(items);
  const out = {};
  for (const s of curriculum.skills) {
    const d = (out[s.domain] ||= { total: 0, mastered: 0, practicing: 0, parent: 0 });
    d.total++;
    const sk = learner.skills[s.id];
    const st = skillState(sk, now, counts[s.id]);
    if (MASTERED.has(st)) d.mastered++;
    else if (st === 'practicing' || st === 'emerging') d.practicing++;
    if (sk && sk.parentEstimated) d.parent++;
  }
  return out;
}

// The stage is complete when every skill that has playable content is mastered.
// New content (new items or recordings) makes it incomplete again by itself.
export function stageProgress(learner, curriculum, items, audioOk, now, opts = {}) {
  const counts = itemCountsBySkill(items);
  const playable = curriculum.sequence.filter((id) => items.some((it) => it.reviewStatus === 'approved'
    && it.targetSkillIds.includes(id) && audioOk(it.audioAssetId) && templateFor(it, id, opts.templateOk)));
  const mastered = playable.filter((id) => MASTERED.has(skillState(learner.skills[id], now, counts[id])));
  return { total: playable.length, mastered: mastered.length, complete: playable.length > 0 && mastered.length === playable.length,
    remaining: playable.filter((id) => !mastered.includes(id)) };
}
