import { parseStructuredKeyRows } from '../evidence/linkedKeySet.mjs';

const REQUIRED_PHASE5A_ROW_TYPES = new Set([
  'required_capability',
  'required_outcome',
  'interaction_pair',
  'sdk_visible_contract',
  'state_transition',
]);

function normalizeCandidate(candidate = {}) {
  return {
    knowledge_pack_row_id: String(candidate.knowledge_pack_row_id || candidate.row_id || '').trim(),
    row_type: String(candidate.row_type || '').trim(),
    title: String(candidate.title || '').trim(),
    required_gate: Boolean(candidate.required_gate),
    status: String(candidate.status || 'unmapped').trim(),
    match_method: String(candidate.match_method || 'bm25').trim(),
    query_source: String(candidate.query_source || '').trim(),
    score: Number(candidate.score || 0),
  };
}

export function buildCoverageLedgerArtifacts({
  featureId,
  candidates = [],
}) {
  const normalizedCandidates = candidates.map(normalizeCandidate);
  const json = {
    feature_id: featureId,
    generated_at: new Date().toISOString(),
    candidates: normalizedCandidates,
  };

  const rows = normalizedCandidates.length > 0
    ? normalizedCandidates
      .map((candidate) => `- ${candidate.knowledge_pack_row_id} | ${candidate.row_type} | ${candidate.title} | ${candidate.match_method} | ${candidate.status} | ${candidate.query_source || 'none'} | ${candidate.score}`)
      .join('\n')
    : '- none';

  const markdown = `# Coverage Ledger

## Scenario Mapping Table
${rows}

## Coverage Distribution Summary
- candidate_count: ${normalizedCandidates.length}

## Explicit Exclusions
- none
`;

  return { json, markdown };
}

export function collectUnresolvedPackRows(candidates = [], rowTypes = REQUIRED_PHASE5A_ROW_TYPES) {
  return candidates
    .map(normalizeCandidate)
    .filter((candidate) => rowTypes.has(candidate.row_type))
    .filter((candidate) => candidate.status === 'unmapped');
}

export function collectRequiredAnalogRowIds(candidates = []) {
  return candidates
    .map(normalizeCandidate)
    .filter((candidate) => candidate.row_type === 'analog_gate')
    .filter((candidate) => candidate.required_gate)
    .map((candidate) => candidate.knowledge_pack_row_id);
}

/**
 * Parse a jira_related_issues_*.md prose file and extract open defects as
 * analog_gate coverage candidates.
 *
 * Three cases:
 *   1. File read failure / non-string input          → THROW with clear message (not a silent skip)
 *   2. Well-formed file with zero recognisable headings → return [] + PHASE_3_ADVISORY log
 *   3. Well-formed file with unknown status values      → skip those headings silently
 *
 * @param {string} content - UTF-8 decoded file content
 * @returns {ReturnType<typeof normalizeCandidate>[]} normalized analog_gate candidates
 */
// Accepts em-dash (U+2014), en-dash (U+2013), hyphen (-), or double-hyphen (--)
// Issue key prefix allows letters followed by optional digits (e.g. BCIN, QA2, CI12)
// to match the repo's canonical Jira-key regex used in workflowState.mjs.
const HEADING_RE = /^###\s+([A-Z][A-Z0-9]+-\d+)\s*(?:—|–|--|-)(?:—|–|--|-)?\s*(.+?)\s*\(([^,)]+),\s*([^)]+)\)\s*$/;
const SECTION_HEADING_RE = /^##\s+(.+)$/;
const OPEN_STATUS_RE = /^(to do|open|in progress|reopened)$/i;
// Word-boundary anchors prevent "Debug" from matching via the "bug" substring.
const DEFECT_SECTION_RE = /\bopen defects?\b|\bdefects?\b|\bbugs?\b/i;
const DEFECT_TITLE_RE = /\bdefect\b|\bbug\b/i;

// Track section headings (## …) and, within each, issue headings
// (### PROJ-123 — Title (Status, Assignee)) that are both a defect
// (by section or by title) and open.
function parseCandidatesFromLines(lines) {
  let currentSection = '';
  const candidates = [];

  for (const line of lines) {
    const sectionMatch = line.match(SECTION_HEADING_RE);
    if (sectionMatch) {
      currentSection = sectionMatch[1].trim();
      continue;
    }

    const headingMatch = line.match(HEADING_RE);
    if (!headingMatch) continue;

    const issueKey = headingMatch[1].trim();
    const title = headingMatch[2].trim();
    const status = headingMatch[3].trim();

    const isDefectSection = DEFECT_SECTION_RE.test(currentSection);
    const isDefectTitle = DEFECT_TITLE_RE.test(title);
    const isDefect = isDefectSection || isDefectTitle;
    const isOpen = OPEN_STATUS_RE.test(status);

    if (isDefect && isOpen) {
      candidates.push(normalizeCandidate({
        knowledge_pack_row_id: issueKey,
        row_type: 'analog_gate',
        required_gate: true,
        status: 'unmapped',
        title,
      }));
    }
  }

  return candidates;
}

function parseCandidatesFromInventory(content) {
  return parseStructuredKeyRows(content)
    .filter((row) => /^(defect|bug)$/i.test(row.type) || /defect/i.test(row.relation))
    .filter((row) => OPEN_STATUS_RE.test(row.status))
    .map((row) => normalizeCandidate({
      knowledge_pack_row_id: row.key,
      row_type: 'analog_gate',
      required_gate: true,
      status: 'unmapped',
      title: row.summary || `${row.key} ${row.type || 'defect'}`,
    }));
}

// Deduplicate by issueKey — an issue can appear in multiple sections; keep first occurrence.
function dedupeByIssueKey(candidates) {
  const seen = new Set();
  return candidates.filter((c) => {
    if (seen.has(c.knowledge_pack_row_id)) return false;
    seen.add(c.knowledge_pack_row_id);
    return true;
  });
}

export function extractAnalogGateCandidates(content) {
  if (typeof content !== 'string') {
    throw new Error(
      `extractAnalogGateCandidates: expected a UTF-8 string but received ${Object.prototype.toString.call(content)}.`
      + ' Ensure the file was read with a UTF-8 encoding and is not a raw Buffer.'
    );
  }

  const dedupedCandidates = dedupeByIssueKey([
    ...parseCandidatesFromInventory(content),
    ...parseCandidatesFromLines(content.split('\n')),
  ]);

  if (dedupedCandidates.length === 0) {
    console.log(
      'PHASE_3_ADVISORY: jira_related_issues_*.md present but extractAnalogGateCandidates yielded 0 rows — check file format'
    );
  }

  return dedupedCandidates;
}

export function collectUnresolvedBlockingAnalogRowIds(candidates = []) {
  return candidates
    .map(normalizeCandidate)
    .filter((candidate) => candidate.row_type === 'analog_gate')
    .filter((candidate) => candidate.required_gate)
    .filter((candidate) => candidate.status === 'unmapped')
    .map((candidate) => candidate.knowledge_pack_row_id);
}
