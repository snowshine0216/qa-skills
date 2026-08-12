// Final-plan-promotion contract: validates the phase5b Blocking/Advisory
// Checkpoint Resolution sections and the Final Disposition bullet. Extracted
// from qaPlanValidators.mjs (Batch 3B) — validateCheckpointDelta's
// advisory-checkpoint block is split into collectAdvisoryCheckpointFailures to
// stay under the 50-line function limit.

import { getSection, hasNonEmptyBullet } from '../qaPlanGrammar/qaPlanSectionGrammar.mjs';
import { extractTableRows } from '../qaPlanGrammar/qaPlanTableGrammar.mjs';
import { parseDisposition, normalizeStatusKeyword } from '../qaPlanGrammar/qaPlanTextMatching.mjs';
import { getAdvisoryCheckpointSection, ADVISORY_TERMINAL } from '../qaPlanGrammar/advisoryStatusGrammar.mjs';
import { collectBlockingCheckpointFindings } from './checkpointAuditContract.mjs';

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

function parseOwnershipRows(content, failures = []) {
  const blockingSection = getSection(content, '## Blocking Checkpoint Resolution')
  const explicitNone = /^\s*[-*]\s*none\s*$/im.test(blockingSection)
  const rawRows = explicitNone ? [] : extractTableRows(blockingSection, 1)
  if (rawRows.some((cells) => cells.length !== 6)) {
    failures.push('Every Phase 5b Blocking Checkpoint Resolution row must have exactly 6 columns.')
  }
  const rows = rawRows.filter((cells) => cells.length === 6).map((cells) => ({
    findingId: String(cells[0] || '').trim(),
    owner: String(cells[1] || '').trim().toLowerCase(),
    evidence: String(cells[2] || '').trim(),
    requiredResolution: String(cells[3] || '').trim(),
    changeSummary: String(cells[4] || '').trim(),
    status: normalizeStatusKeyword(cells[5]),
  }))
  if (rawRows.length === 0 && !explicitNone) {
    failures.push('Phase 5b Blocking Checkpoint Resolution must use the 6-column ownership schema or an explicit none marker.')
  }
  return rows
}

export function validateCheckpointDeltaOwnership(content) {
  const failures = []
  const rows = parseOwnershipRows(content, failures)
  const seenIds = new Set()
  for (const row of rows) {
    if (!/^P5B-(?:CP(?:0[1-9]|1[0-7])|SUPPORTING-CONTEXT)$/.test(row.findingId)) {
      failures.push(`Phase 5b finding must use the canonical checkpoint ID P5B-CP01..P5B-CP17 or P5B-SUPPORTING-CONTEXT: ${row.findingId || 'missing'}`)
    }
    if (seenIds.has(row.findingId)) failures.push(`Phase 5b duplicate stable finding ID: ${row.findingId}`)
    seenIds.add(row.findingId)
    if (row.owner !== 'phase5b') failures.push(`${row.findingId || 'Phase 5b finding'} must declare owner=phase5b.`)
    if (!row.evidence) failures.push(`${row.findingId || 'Phase 5b finding'} must cite evidence.`)
    if (!row.requiredResolution) failures.push(`${row.findingId || 'Phase 5b finding'} must include a required resolution.`)
    if (!['open', 'blocked', 'resolved'].includes(row.status)) {
      failures.push(`${row.findingId || 'Phase 5b finding'} has invalid status: ${row.status || 'missing'}.`)
    }
    if (row.status === 'resolved' && (!row.changeSummary || /^(none|no change|unchanged)$/i.test(row.changeSummary))) {
      failures.push(`${row.findingId} is marked resolved without a recorded change.`)
    }
  }
  const finalDisposition = getSection(content, '## Final Disposition')
  const { values } = parseDisposition(finalDisposition, ['accept', 'return phase5b'])
  if (values.includes('accept') && rows.some((row) => row.status !== 'resolved')) {
    failures.push('Final Disposition cannot accept while Phase 5b-owned checkpoint findings remain open.')
  }
  return { ok: failures.length === 0, failures, warnings: [] }
}

export function validateCheckpointResolutionConsistency(auditContent, deltaContent) {
  const failures = []
  const deltaRows = parseOwnershipRows(deltaContent, failures)
  const auditFindings = collectBlockingCheckpointFindings(auditContent)
  for (const finding of auditFindings) {
    const row = deltaRows.find((candidate) => candidate.findingId === finding.findingIdPrefix)
    if (!row) {
      failures.push(`${finding.checkpoint} fails in checkpoint_audit but has no matching ${finding.findingIdPrefix} finding in checkpoint_delta.`)
      continue
    }
    if (row.requiredResolution !== finding.requiredAction) {
      failures.push(`${row.findingId} required_resolution must match the checkpoint audit required action exactly.`)
    }
    if (!['open', 'blocked'].includes(row.status)) {
      failures.push(`${row.findingId} must remain open or blocked while its checkpoint_audit row is fail.`)
    }
  }
  const finalDisposition = getSection(deltaContent, '## Final Disposition')
  const { values } = parseDisposition(finalDisposition, ['accept', 'return phase5b'])
  if (auditFindings.length > 0 && values.includes('accept')) {
    failures.push('Final Disposition cannot accept while checkpoint_audit still contains failed checkpoints.')
  }
  return { ok: failures.length === 0, failures, warnings: [] }
}

export function validateCheckpointDelta(content) {
  const options = arguments[1] || {};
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
  if (options.requireOwnership === true) {
    failures.push(...validateCheckpointDeltaOwnership(content).failures)
  }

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
