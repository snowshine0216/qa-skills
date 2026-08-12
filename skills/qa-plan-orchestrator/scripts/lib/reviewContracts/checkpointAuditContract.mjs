// Final-plan-promotion contract: validates the ## Checkpoint Summary table
// (all 17 required checkpoints plus supporting_context_and_gap_readiness,
// each with evidence and, on failure, a required action) and the
// ## Release Recommendation section. Extracted from qaPlanValidators.mjs
// (Batch 3B).

import { getSection, hasNonEmptyBullet, normalizeContent } from '../qaPlanGrammar/qaPlanSectionGrammar.mjs';
import { extractRowsForSection } from '../qaPlanGrammar/qaPlanTableGrammar.mjs';

export const REQUIRED_CHECKPOINTS = [
  'Checkpoint 1',
  'Checkpoint 2',
  'Checkpoint 3',
  'Checkpoint 4',
  'Checkpoint 5',
  'Checkpoint 6',
  'Checkpoint 7',
  'Checkpoint 8',
  'Checkpoint 9',
  'Checkpoint 10',
  'Checkpoint 11',
  'Checkpoint 12',
  'Checkpoint 13',
  'Checkpoint 14',
  'Checkpoint 15',
  'Checkpoint 16',
  'Checkpoint 17',
];

const REQUIRED_AUDIT_ROWS = [...REQUIRED_CHECKPOINTS, 'supporting_context_and_gap_readiness'];
const VALID_AUDIT_STATUSES = new Set(['pass', 'fail']);

export function collectBlockingCheckpointFindings(content) {
  return extractRowsForSection(content, '## Checkpoint Summary', 5)
    .map((cells) => ({
      checkpoint: String(cells[1] || '').trim(),
      status: String(cells[2] || '').trim().toLowerCase(),
      evidence: String(cells[3] || '').trim(),
      requiredAction: String(cells[4] || '').trim(),
    }))
    .filter((row) => row.status === 'fail')
    .map((row) => ({
      ...row,
      findingIdPrefix: /^Checkpoint\s+(\d+)$/i.test(row.checkpoint)
        ? `P5B-CP${String(row.checkpoint.match(/\d+/)[0]).padStart(2, '0')}`
        : 'P5B-SUPPORTING-CONTEXT',
    }))
}

export function validateCheckpointAudit(content) {
  const options = arguments[1] || {};
  const failures = [];
  const rows = extractRowsForSection(content, '## Checkpoint Summary', 5).map((cells) => ({
    checkpointGroup: cells[0],
    checkpoint: cells[1],
    status: String(cells[2] || '').toLowerCase(),
    evidence: cells[3],
    requiredAction: cells[4],
  }));
  const counts = rows.reduce((all, row) => ({ ...all, [row.checkpoint]: (all[row.checkpoint] || 0) + 1 }), {});
  const found = new Set(Object.keys(counts));
  for (const checkpoint of REQUIRED_AUDIT_ROWS) {
    if (!found.has(checkpoint)) {
      failures.push(`Checkpoint audit is missing ${checkpoint}`);
    }
  }
  for (const [checkpoint, count] of Object.entries(counts)) {
    if (count > 1) failures.push(`Checkpoint audit has duplicate row: ${checkpoint}`);
  }
  for (const row of rows) {
    if (!VALID_AUDIT_STATUSES.has(row.status)) {
      failures.push(`${row.checkpoint} has invalid status: ${row.status || 'missing'}. Expected: pass or fail.`);
    }
    if (!row.evidence || row.evidence === 'none') {
      failures.push(`${row.checkpoint} must cite evidence.`);
    }
    if (row.status === 'fail' && (!row.requiredAction || row.requiredAction === 'none')) {
      failures.push(`${row.checkpoint} must include a required action when it fails.`);
    }
  }
  const releaseRecommendation = getSection(content, '## Release Recommendation');
  if (!hasNonEmptyBullet(releaseRecommendation)) {
    failures.push('Release Recommendation is required.');
  }
  const text = normalizeContent(content);
  for (const analogRowId of options.requiredAnalogRowIds || []) {
    if (!text.includes(analogRowId)) {
      failures.push(`Checkpoint audit must trace required analog gate row id: ${analogRowId}`);
    }
  }
  for (const analogRowId of options.unresolvedBlockingAnalogRowIds || []) {
    if (!releaseRecommendation.includes(analogRowId)) {
      failures.push(`Release Recommendation must enumerate unresolved blocking analog row ids before ship: ${analogRowId}`);
    }
  }
  return { ok: failures.length === 0, failures, warnings: [] };
}
