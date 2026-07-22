// Coverage-preservation contract: token-overlap-based scenario equivalence
// used to decide whether a before/after scenario pair is the same scenario
// (possibly retitled/reworded) versus a genuine removal. Extracted from
// qaPlanValidators.mjs (Batch 3B).

import { tokenizeReference } from '../qaPlanGrammar/qaPlanTextMatching.mjs';

const CONTRADICTORY_TOKEN_GROUPS = [
  ['enable', 'disable'],
  ['enabled', 'disabled'],
  ['read', 'unread'],
  ['open', 'close'],
  ['opened', 'closed'],
  ['valid', 'invalid'],
  ['grant', 'revoke'],
  ['allow', 'deny'],
  ['success', 'failure'],
  ['online', 'offline'],
];

export function overlapRatio(leftTokens, rightTokens) {
  if (leftTokens.length === 0 || rightTokens.length === 0) return 0;
  const right = new Set(rightTokens);
  const overlap = leftTokens.filter((token) => right.has(token)).length;
  return overlap / Math.max(leftTokens.length, rightTokens.length);
}

export function areEquivalentScenarioTitles(leftTitle, rightTitle) {
  if (leftTitle === rightTitle) return true;
  const leftTokens = tokenizeReference(leftTitle);
  const rightTokens = tokenizeReference(rightTitle);
  return overlapRatio(leftTokens, rightTokens) > 0.5
    && !hasContradictoryTokens(leftTokens, rightTokens);
}

export function hasContradictoryTokens(leftTokens, rightTokens) {
  // Structurally equivalent blocks (>80% token overlap) are not contradictions
  if (overlapRatio(leftTokens, rightTokens) > 0.8) return false;
  const left = new Set(leftTokens);
  const right = new Set(rightTokens);
  return CONTRADICTORY_TOKEN_GROUPS.some(([a, b]) => {
    return (left.has(a) && right.has(b))
      || (left.has(b) && right.has(a));
  });
}

export function areEquivalentScenarioEntries(beforeEntry, afterEntry) {
  if (!afterEntry) return false;
  if (beforeEntry.topLayer !== afterEntry.topLayer) return false;
  if (!areEquivalentScenarioTitles(beforeEntry.title, afterEntry.title)) return false;

  const beforeBlockTokens = tokenizeReference(beforeEntry.block);
  const afterBlockTokens = tokenizeReference(afterEntry.block);
  return overlapRatio(beforeBlockTokens, afterBlockTokens) > 0.6
    && !hasContradictoryTokens(beforeBlockTokens, afterBlockTokens);
}

export function isClarifiedBodyPreserved(beforeEntry, afterEntry) {
  // A `clarified` status means the scenario was intentionally retitled. The general equivalence
  // check gates on title-token overlap (>0.5), which a deliberate, accurate retitle can legitimately
  // fall below — so for the `clarified` status we judge preservation on the body alone: same top
  // layer, block-token overlap above the same 0.6 threshold areEquivalentScenarioEntries uses, and no
  // contradictory step tokens. This does not loosen general equivalence; it only recognises that a
  // retitled scenario whose steps survive is still preserved.
  if (!afterEntry) return false;
  if (beforeEntry.topLayer !== afterEntry.topLayer) return false;
  const beforeBlockTokens = tokenizeReference(beforeEntry.block);
  const afterBlockTokens = tokenizeReference(afterEntry.block);
  return overlapRatio(beforeBlockTokens, afterBlockTokens) > 0.6
    && !hasContradictoryTokens(beforeBlockTokens, afterBlockTokens);
}

export function areRelatedScenarioEntries(beforeEntry, afterEntry, { allowTopLayerChange = false } = {}) {
  if (!afterEntry) return false;
  if (!allowTopLayerChange && beforeEntry.topLayer !== afterEntry.topLayer) return false;

  const beforeTitleTokens = tokenizeReference(beforeEntry.title);
  const afterTitleTokens = tokenizeReference(afterEntry.title);
  const beforeBlockTokens = tokenizeReference(beforeEntry.block);
  const afterBlockTokens = tokenizeReference(afterEntry.block);
  const hasContradiction = hasContradictoryTokens(beforeTitleTokens, afterTitleTokens)
    || hasContradictoryTokens(beforeBlockTokens, afterBlockTokens);
  if (hasContradiction) return false;

  return overlapRatio(beforeTitleTokens, afterTitleTokens) > 0.2
    || overlapRatio(beforeBlockTokens, afterBlockTokens) > 0.2;
}

export function classifyAuditCurrentStatus(status) {
  const normalized = String(status || '').trim().toLowerCase();
  if (/out[_ ]of[_ ]scope/.test(normalized)) return 'out_of_scope';
  if (/defer/.test(normalized)) return 'deferred';
  if (/remove|deleted|drop/.test(normalized)) return 'removed';
  if (/split/.test(normalized)) return 'split';
  if (/clarif|rename|retitle|rewrite/.test(normalized)) return 'clarified';
  if (/preserv|remain|keep/.test(normalized)) return 'preserved';
  return 'other';
}
