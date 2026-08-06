// Context-coverage-audit contract: validates the Phase 0/3 context index
// (feature classification + traceability + mandatory coverage candidates),
// the Context Artifact Coverage Audit table, and the Artifact Inventory
// cross-check between them. Extracted from qaPlanValidators.mjs (Batch 3B).

import { getSection, hasNonEmptyBullet, listMissingHeadings } from '../qaPlanGrammar/qaPlanSectionGrammar.mjs';
import { extractTableRows, extractRowsForSection } from '../qaPlanGrammar/qaPlanTableGrammar.mjs';

export const CONTEXT_COVERAGE_DISPOSITIONS = Object.freeze([
  'consumed',
  'referenced',
  'excluded',
  'out_of_scope',
])

const REQUIRED_CONTEXT_HEADINGS = [
  '## Feature Summary',
  '## Feature Classification',
  '## Source Inventory',
  '## Primary User Journeys',
  '## Entry Points',
  '## Core Capability Families',
  '## Error / Recovery Behaviors',
  '## Known Risks / Regressions',
  '## Permissions / Auth / Data Constraints',
  '## Environment / Platform Constraints',
  '## Setup / Fixtures Needed',
  '## Unsupported / Deferred / Ambiguous',
  '## Mandatory Coverage Candidates',
  '## Traceability Map',
];

function findClassification(section) {
  const match = section.match(/\b(user_facing|non_user_facing)\b/);
  return match ? match[1] : null;
}

function hasClassificationEvidence(section) {
  return /(source artifact|user confirmation)/i.test(section);
}

function extractCandidateIds(section) {
  return section
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.startsWith('- '))
    .map((line) => line.slice(2).split('|')[0]?.trim())
    .filter(Boolean);
}

export function validateContextIndex(content) {
  const failures = [];
  const missingHeadings = listMissingHeadings(content, REQUIRED_CONTEXT_HEADINGS);
  if (missingHeadings.length > 0) {
    failures.push(`Missing required headings: ${missingHeadings.join(', ')}`);
  }

  const classificationSection = getSection(content, '## Feature Classification');
  const classification = findClassification(classificationSection);
  if (!classification) {
    failures.push('## Feature Classification is missing a valid classification value.');
  }
  if (classification && !hasClassificationEvidence(classificationSection)) {
    failures.push('## Feature Classification must cite source evidence or explicit user confirmation.');
  }

  const traceabilitySection = getSection(content, '## Traceability Map');
  if (!hasNonEmptyBullet(traceabilitySection)) {
    failures.push('## Traceability Map must contain at least one extracted fact row.');
  }

  const candidatesSection = getSection(content, '## Mandatory Coverage Candidates');
  const candidateIds = extractCandidateIds(candidatesSection);
  if (classification === 'user_facing' && candidateIds.length === 0) {
    failures.push('Mandatory coverage candidates are required for user_facing features.');
  }

  return {
    ok: failures.length === 0,
    failures,
    warnings: [],
    classification,
    candidateIds,
  };
}

export function validateContextCoverageAudit(content, requiredEntries = [], options = {}) {
  const failures = [];
  const rows = extractRowsForSection(content, '## Context Artifact Coverage Audit', 6).map((cells) => ({
    artifactPath: cells[0],
    artifactSection: cells[1],
    disposition: cells[2],
    mappedPlanSection: cells[3],
    checkpoint: cells[4],
    notes: cells[5],
  }));
  const covered = new Set(rows.map((row) => `${row.artifactPath}::${row.artifactSection}`));
  for (const entry of requiredEntries) {
    if (!covered.has(entry)) {
      failures.push(`Missing context audit row for ${entry}`);
    }
  }
  for (const row of rows) {
    if (!row.disposition) {
      failures.push(`Context audit row is missing a disposition for ${row.artifactPath}`);
    }
    if (row.disposition === 'consumed' && !row.mappedPlanSection) {
      failures.push(`Consumed context audit row must include a mapped plan section for ${row.artifactPath}`);
    }
  }

  if (options.requireSupportingAuditSection) {
    const supportRows = extractRowsForSection(content, '## Supporting Artifact Coverage Audit', 6);
    if (supportRows.length === 0) {
      failures.push('Missing ## Supporting Artifact Coverage Audit section.');
    }
  }
  if (options.requireDeepResearchAuditSection) {
    const researchRows = extractRowsForSection(content, '## Deep Research Coverage Audit', 6);
    if (researchRows.length === 0) {
      failures.push('Missing ## Deep Research Coverage Audit section.');
    }
  }
  return { ok: failures.length === 0, failures, warnings: [] };
}

export function validateArtifactInventoryCoverage(reviewNotes) {
  const inventorySection = getSection(reviewNotes, '## Artifact Inventory');
  if (!inventorySection) {
    return { ok: false, failures: ['## Artifact Inventory section is missing — emit inventory before auditing.'], warnings: [] };
  }

  const inventoryCount = inventorySection.split('\n').filter((l) =>
    /^\s*- ##\s/.test(l) || /^\s*- ##$/.test(l)
  ).length;

  // The Artifact Inventory enumerates one `- ## heading` sub-bullet per (artifact, ## section)
  // pair, and those pairs are audited one-per-row in ## Context Artifact Coverage Audit — so the
  // inventory sub-bullets correspond 1:1 with the section-bearing audit rows. Heading-less files
  // are audited as `(document)` rows that carry no inventory sub-bullet, so they are excluded from
  // this count. The ## Section Review Checklist is a separate axis (one row per canonical top-layer
  // of the plan, per the phase5a contract) and must NOT be summed here — doing so mixes two
  // dimensions and makes the count unsatisfiable whenever both tables are present.
  const auditSection = getSection(reviewNotes, '## Context Artifact Coverage Audit');
  const sectionCoverageRows = extractTableRows(auditSection, 1).filter((cells) =>
    /^##\s/.test(String(cells[1] || ''))
  ).length;

  const failures = [];

  if (inventoryCount > sectionCoverageRows) {
    failures.push(`Artifact Inventory lists ${inventoryCount} sections but only ${sectionCoverageRows} section coverage rows found — missing coverage rows.`);
  } else if (inventoryCount < sectionCoverageRows) {
    failures.push(`Artifact Inventory lists ${inventoryCount} sections but ${sectionCoverageRows} section coverage rows found — phantom coverage rows.`);
  }

  return { ok: failures.length === 0, failures, warnings: [] };
}
