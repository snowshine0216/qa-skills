// Final-plan-promotion contract: validates review_delta's Blocking Findings
// Resolution, Advisory Findings Resolution, and Verdict After Refactor
// sections, plus the phase5a Unresolved Executability Items follow-up.
// Extracted from qaPlanValidators.mjs (Batch 3B) — validateReviewDelta's
// advisory-findings block is split into collectAdvisoryFindingsResolutionFailures
// to stay under the 50-line function limit.

import { getSection, hasNonEmptyBullet, normalizeContent } from '../qaPlanGrammar/qaPlanSectionGrammar.mjs';
import { extractTableRows } from '../qaPlanGrammar/qaPlanTableGrammar.mjs';
import { parseDisposition, tokenizeReference, normalizeStatusKeyword } from '../qaPlanGrammar/qaPlanTextMatching.mjs';
import { getAdvisorySection, ADVISORY_TERMINAL, BLOCKING_TERMINAL } from '../qaPlanGrammar/advisoryStatusGrammar.mjs';

function collectAdvisoryFindingsResolutionFailures(content) {
  const failures = [];
  // Advisory findings must all have terminal-status entries.
  // Enforcement is here (structural) and in validatePhase5aAcceptanceGate (semantic cross-file).
  // validateSectionReviewChecklist is NOT an enforcement point for advisory findings.
  const advisorySection = getAdvisorySection(content);
  const advisoryRows = extractTableRows(advisorySection, 3);
  const advisoryNone = /\bnone\b/i.test(advisorySection);
  if (advisoryRows.length === 0 && !advisoryNone) {
    failures.push('## Advisory Findings Resolution must contain at least one row or explicit none marker.');
  }
  for (const cells of advisoryRows) {
    const resolutionSummary = String(cells[1] || '').trim();
    if (!resolutionSummary) {
      failures.push('Advisory finding must include a non-empty resolution-summary.');
    }
    const bypassIndex = cells.findIndex(c => String(c || '').toLowerCase().trim() === 'bypass-review');
    if (bypassIndex !== -1) {
      const reviewerId = String(cells[bypassIndex + 1] || '').trim();
      const reason = String(cells[bypassIndex + 2] || '').trim();
      if (!reviewerId || !reason) {
        failures.push(`Advisory bypass-review finding must include reviewer ID and reason.`);
      }
    } else {
      const status = normalizeStatusKeyword(cells[cells.length - 1]);
      if (status === 'bypass-review') {
        // Inline-reason form `bypass-review — reason: …` collapses reviewer + reason
        // into the status cell. Reject so the suffix-stripping normalizer cannot
        // smuggle malformed bypass-review rows past the reviewer/reason gate.
        failures.push(`Advisory bypass-review finding must include reviewer ID and reason in separate cells.`);
      } else if (!ADVISORY_TERMINAL.has(status)) {
        failures.push(`Advisory finding has non-terminal status: ${status}. Expected: resolved, acknowledged, accepted-risk, or bypass-review.`);
      }
    }
  }
  return failures;
}

export function validateReviewDelta(content) {
  const failures = [];
  const blockingSection = getSection(content, '## Blocking Findings Resolution');
  const rows = extractTableRows(blockingSection, 5);
  const explicitNone = /\bnone\b/i.test(blockingSection);
  if (rows.length === 0 && !explicitNone) {
    failures.push('## Blocking Findings Resolution must contain at least one finding row or explicit none marker.');
  }

  for (const cells of rows) {
    const status = normalizeStatusKeyword(cells[cells.length - 1]);
    if (!BLOCKING_TERMINAL.has(status)) {
      failures.push(`Blocking finding has non-terminal status: ${status}. Expected: resolved or blocked.`);
    }
  }

  failures.push(...collectAdvisoryFindingsResolutionFailures(content));

  const verdictSection = getSection(content, '## Verdict After Refactor');
  if (!hasNonEmptyBullet(verdictSection)) {
    failures.push('## Verdict After Refactor must contain an explicit terminal disposition.');
  } else {
    // Only the first non-empty bullet is the disposition; remaining bullets are narrative context
    const firstBulletLine = verdictSection.split('\n').find((line) => line.trim().startsWith('- ')) ?? '';
    const { values, invalid } = parseDisposition(firstBulletLine, ['accept', 'return phase5a']);
    if (values.length === 0) {
      failures.push('## Verdict After Refactor must contain one disposition bullet.');
    }
    if (invalid.length > 0) {
      failures.push(`## Verdict After Refactor has invalid disposition: ${invalid.join(', ')}`);
    }
  }

  return { ok: failures.length === 0, failures, warnings: [] };
}

export function validateUnresolvedStepHandling(reviewContent, draftContent, researchArtifacts = []) {
  const failures = [];
  const reviewSection = getSection(reviewContent, '## Unresolved Executability Items');
  if (!hasNonEmptyBullet(reviewSection)) {
    return { ok: true, failures, warnings: [] };
  }

  const lowerDraft = normalizeContent(draftContent).toLowerCase();
  if (!lowerDraft.includes('comment:')) {
    failures.push('Unresolved executability items require an explicit comment in the draft.');
  }
  if (!/next action/i.test(draftContent)) {
    failures.push('Unresolved executability items require a recorded next action.');
  }
  if (!/research_executability_/i.test(draftContent) && researchArtifacts.length === 0) {
    failures.push('Unresolved executability items require linked research artifacts when research was needed.');
  }

  const unresolvedItems = reviewSection
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.startsWith('- '))
    .map((line) => line.slice(2));

  for (const item of unresolvedItems) {
    const tokens = tokenizeReference(item).slice(0, 3);
    const matchedTokens = tokens.filter((token) => lowerDraft.includes(token));
    if (tokens.length > 0 && matchedTokens.length < Math.min(2, tokens.length)) {
      failures.push(`Draft does not preserve unresolved item context: ${item}`);
    }
  }

  return { ok: failures.length === 0, failures, warnings: [] };
}
