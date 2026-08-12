// Final-plan-promotion contract: validates the phase5b Blocking/Advisory
// Checkpoint Resolution sections and the Final Disposition bullet. Extracted
// from qaPlanValidators.mjs (Batch 3B) — validateCheckpointDelta's
// advisory-checkpoint block is split into collectAdvisoryCheckpointFailures to
// stay under the 50-line function limit.

import { getSection, hasNonEmptyBullet } from '../qaPlanGrammar/qaPlanSectionGrammar.mjs';
import { extractTableRows } from '../qaPlanGrammar/qaPlanTableGrammar.mjs';
import { parseDisposition, normalizeStatusKeyword } from '../qaPlanGrammar/qaPlanTextMatching.mjs';
import { getAdvisoryCheckpointSection, ADVISORY_TERMINAL } from '../qaPlanGrammar/advisoryStatusGrammar.mjs';

function collectAdvisoryCheckpointFailures(content) {
  const failures = [];
  const advisoryCheckSection = getAdvisoryCheckpointSection(content);
  const advisoryCheckRows = extractTableRows(advisoryCheckSection, 2);
  const advisoryCheckNone = /\bnone\b/i.test(advisoryCheckSection);
  if (advisoryCheckRows.length === 0 && !advisoryCheckNone) {
    failures.push('## Advisory Checkpoint Resolution must contain at least one row or explicit none marker.');
  }
  for (const cells of advisoryCheckRows) {
    const bypassIdx = cells.findIndex(c => String(c || '').toLowerCase().trim() === 'bypass-review');
    if (bypassIdx !== -1) {
      const reviewerId = String(cells[bypassIdx + 1] || '').trim();
      const reason = String(cells[bypassIdx + 2] || '').trim();
      if (!reviewerId || !reason) {
        failures.push(`Advisory checkpoint bypass-review entry must include reviewer ID and reason.`);
      }
    } else {
      const status = normalizeStatusKeyword(cells[cells.length - 1]);
      if (status === 'bypass-review') {
        // Inline-reason form `bypass-review — reason: …` collapses reviewer + reason
        // into the status cell. Reject so the suffix-stripping normalizer cannot
        // smuggle malformed bypass-review rows past the reviewer/reason gate.
        failures.push(`Advisory checkpoint bypass-review entry must include reviewer ID and reason in separate cells.`);
      } else if (!ADVISORY_TERMINAL.has(status)) {
        failures.push(`Advisory checkpoint has non-terminal status: ${status}. Expected: resolved, acknowledged, accepted-risk, or bypass-review.`);
      }
    }
  }
  return failures;
}

export function validateCheckpointDelta(content) {
  const failures = [];
  const blockingSection = getSection(content, '## Blocking Checkpoint Resolution');
  const explicitNone = /\bnone\b/i.test(blockingSection);
  const rawRows = extractTableRows(blockingSection, 4);
  const blockingRows = rawRows.map((cells) => {
    const status = normalizeStatusKeyword(cells[cells.length - 1]);
    const changeSummary = cells.length >= 5 ? cells[3] : cells[2];
    return {
      checkpointId: cells[0],
      changeSummary: String(changeSummary || '').trim(),
      status,
    };
  });
  if (blockingRows.length === 0 && !explicitNone) {
    failures.push('Blocking Checkpoint Resolution must contain at least one row or explicit none marker.');
  }
  for (const row of blockingRows) {
    if (row.status === 'resolved' && (!row.changeSummary || /^(none|no change|unchanged)$/i.test(row.changeSummary))) {
      failures.push(`${row.checkpointId} is marked resolved without a recorded change.`);
    }
  }

  failures.push(...collectAdvisoryCheckpointFailures(content));

  const finalDisposition = getSection(content, '## Final Disposition');
  if (!hasNonEmptyBullet(finalDisposition)) {
    failures.push('Final Disposition is required.');
  } else {
    // Only the first non-empty bullet is the disposition; remaining bullets are narrative context
    const firstBulletLine = finalDisposition.split('\n').find((line) => line.trim().startsWith('- ')) ?? '';
    const { values, invalid } = parseDisposition(firstBulletLine, ['accept', 'return phase5b']);
    if (values.length === 0) {
      failures.push('Final Disposition must contain one disposition bullet.');
    }
    if (invalid.length > 0) {
      failures.push(`Final Disposition has invalid disposition: ${invalid.join(', ')}`);
    }
    if (values.includes('accept') && blockingRows.some((row) => row.status !== 'resolved')) {
      failures.push('Final Disposition cannot accept while blocking checkpoint findings remain open.');
    }
  }
  return { ok: failures.length === 0, failures, warnings: [] };
}
