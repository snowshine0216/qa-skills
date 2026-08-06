// Coverage-preservation contract: audits the `## Coverage Preservation Audit`
// table against the before/after draft scenario entries — every scenario
// missing from a later round must have a row whose claimed disposition
// (preserved/clarified/split/removed/deferred/out_of_scope) is actually true
// of the rewritten draft, and removal/deferral must cite justification.
// validateDraftCoveragePreservation is the unaudited sibling check used
// outside the phase5a review flow. Extracted from qaPlanValidators.mjs
// (Batch 3B) — validateCoveragePreservationAudit's row-shape loop and
// per-missing-entry loop are split into helpers to stay under the 50-line
// function limit.

import { extractRowsForSection } from '../qaPlanGrammar/qaPlanTableGrammar.mjs';
import { auditedRemovals } from './coveragePreservationAudit.mjs';
import { validateCoveragePreservationAuditHeader } from './coveragePreservationAuditHeader.mjs';
import { parseDraftScenarioEntries, findScenarioBlockByTitle } from '../promptDrafting/draftScenarioEntries.mjs';
import {
  areEquivalentScenarioTitles,
  areEquivalentScenarioEntries,
  isClarifiedBodyPreserved,
  areRelatedScenarioEntries,
  classifyAuditCurrentStatus,
} from '../scenarioOps/scenarioEquivalence.mjs';

export const COVERAGE_PRESERVATION_CURRENT_STATUSES = Object.freeze([
  'preserved',
  'clarified',
  'split',
  'removed',
  'deferred',
  'out_of_scope',
])

export const COVERAGE_PRESERVATION_DISPOSITIONS = Object.freeze([
  'pass',
  'rewrite_required',
])

export function parseCoveragePreservationRows(content) {
  return extractRowsForSection(content, '## Coverage Preservation Audit', 6).map((cells) => ({
    renderedPlanPath: cells[0],
    priorRoundStatus: cells[1],
    currentRoundStatus: cells[2],
    evidenceSource: cells[3],
    disposition: String(cells[4] || '').toLowerCase(),
    reason: cells[5],
  }));
}

export function hasScopeReductionJustification(text) {
  return /(evidence|jira|confluence|source|user|confirmed|confirmation|unsupported|explicit|dependency|excluded|exclusion|proven)/i
    .test(String(text || ''));
}

function collectCoveragePreservationRowShapeFailures(auditRows) {
  const failures = [];
  for (const row of auditRows) {
    if (!row.renderedPlanPath || !row.priorRoundStatus || !row.currentRoundStatus || !row.evidenceSource || !row.reason) {
      failures.push('Coverage Preservation Audit rows must include rendered path, prior status, current status, evidence source, disposition, and reason.');
    }
    if (!['pass', 'rewrite_required'].includes(row.disposition)) {
      failures.push(`Coverage Preservation Audit row has invalid disposition: ${row.disposition || 'none'}`);
    }
  }
  return failures;
}

function hasAuditedMergeTarget(beforeEntry, afterEntries, auditSidecar) {
  const audit = auditedRemovals(auditSidecar).get(beforeEntry.title);
  if (!audit || !['merged-into', 'superseded-by'].includes(audit.disposition)) return false;
  return afterEntries.some((entry) => entry.title === audit.target_title);
}

function validateCoveragePreservationRowForEntry(beforeEntry, { rowsByPath, afterEntries, auditSidecar }) {
  const failures = [];
  const auditRow = rowsByPath.get(beforeEntry.path);
  if (!auditRow) {
    failures.push(`Missing coverage audit row for prior-round scenario: ${beforeEntry.path}`);
    return failures;
  }

  const equivalentEntry = afterEntries.find((entry) => areEquivalentScenarioEntries(beforeEntry, entry));
  const afterByTitle = new Map(afterEntries.map((entry) => [entry.title, entry]));
  const movedEntry = afterByTitle.get(beforeEntry.title);
  const relatedEntries = afterEntries.filter((entry) => areRelatedScenarioEntries(beforeEntry, entry, { allowTopLayerChange: true }));
  const statusClass = classifyAuditCurrentStatus(auditRow.currentRoundStatus);
  // A `clarified` (retitled) scenario preserves coverage when its steps survive under a new
  // title, even if the retitle drops title-token overlap below the equivalence gate.
  const clarifiedBodyPreserved = statusClass === 'clarified'
    && afterEntries.some((entry) => isClarifiedBodyPreserved(beforeEntry, entry));
  const clarifiedByAuditedMerge = statusClass === 'clarified'
    && hasAuditedMergeTarget(beforeEntry, afterEntries, auditSidecar);
  const movedToOutOfScope = movedEntry?.topLayer === 'Out of Scope / Assumptions'
    || equivalentEntry?.topLayer === 'Out of Scope / Assumptions'
    || statusClass === 'out_of_scope';

  if ((statusClass === 'preserved' || statusClass === 'clarified')
    && !equivalentEntry && !clarifiedBodyPreserved && !clarifiedByAuditedMerge) {
    failures.push(`Coverage Preservation Audit row claims ${statusClass} but the rewritten draft does not preserve the scenario: ${beforeEntry.path}`);
    return failures;
  }

  if (statusClass === 'split' && relatedEntries.length < 2) {
    failures.push(`Coverage Preservation Audit row claims split but the rewritten draft does not split the scenario into multiple preserved children: ${beforeEntry.path}`);
    return failures;
  }

  if ((statusClass === 'removed' || statusClass === 'deferred' || statusClass === 'out_of_scope')
    && equivalentEntry && auditRow.disposition === 'pass') {
    failures.push(`Coverage Preservation Audit row claims ${statusClass} but an equivalent scenario is still present in the rewritten draft: ${beforeEntry.path}`);
    return failures;
  }

  if ((statusClass === 'removed' || statusClass === 'deferred' || movedToOutOfScope)
    && !hasScopeReductionJustification(`${auditRow.evidenceSource} ${auditRow.reason}`)) {
    failures.push(
      `Removed, deferred, or Out of Scope treatment requires source evidence or explicit user direction: ${beforeEntry.path}`
    );
  }
  return failures;
}

export function validateCoveragePreservationAudit(reviewNotesContent, beforeDraftContent, afterDraftContent, options = {}) {
  const failures = validateCoveragePreservationAuditHeader(reviewNotesContent);
  const beforeEntries = parseDraftScenarioEntries(beforeDraftContent);
  const afterEntries = parseDraftScenarioEntries(afterDraftContent);
  const auditRows = parseCoveragePreservationRows(reviewNotesContent);
  const rowsByPath = new Map(auditRows.map((row) => [row.renderedPlanPath, row]));
  const afterPaths = new Set(afterEntries.map((entry) => entry.path));
  const missingEntries = beforeEntries.filter((entry) => !afterPaths.has(entry.path));

  if (missingEntries.length > 0 && auditRows.length === 0) {
    failures.push('## Coverage Preservation Audit is required when a later round has fewer scenarios than the prior round.');
  }

  failures.push(...collectCoveragePreservationRowShapeFailures(auditRows));

  for (const beforeEntry of missingEntries) {
    failures.push(...validateCoveragePreservationRowForEntry(beforeEntry, {
      rowsByPath, afterEntries, auditSidecar: options.auditSidecar,
    }));
  }

  return { ok: failures.length === 0, failures, warnings: [] };
}

export function validateDraftCoveragePreservation(beforeDraftContent, afterDraftContent, options = {}) {
  const failures = [];
  const beforeEntries = parseDraftScenarioEntries(beforeDraftContent);
  const afterEntries = parseDraftScenarioEntries(afterDraftContent);
  const afterPaths = new Set(afterEntries.map((entry) => entry.path));
  const afterByTitle = new Map(afterEntries.map((entry) => [entry.title, entry]));
  const allowTopLayerChange = Boolean(options.allowTopLayerChange);
  const audited = auditedRemovals(options.auditSidecar);

  for (const beforeEntry of beforeEntries) {
    if (afterPaths.has(beforeEntry.path)) continue;
    const clarifiedEntry = afterEntries.find((entry) => {
      if (allowTopLayerChange) {
        return areRelatedScenarioEntries(beforeEntry, entry, { allowTopLayerChange: true })
          && areEquivalentScenarioTitles(beforeEntry.title, entry.title);
      }
      return areEquivalentScenarioEntries(beforeEntry, entry);
    });
    if (clarifiedEntry) continue;
    const movedEntry = afterByTitle.get(beforeEntry.title);
    const relatedOutOfScopeEntry = afterEntries.find((entry) => {
      return entry.topLayer === 'Out of Scope / Assumptions'
        && areRelatedScenarioEntries(beforeEntry, entry, { allowTopLayerChange: true });
    });
    const movedBlock = relatedOutOfScopeEntry ? relatedOutOfScopeEntry.block : (movedEntry ? findScenarioBlockByTitle(afterDraftContent, movedEntry.title) : '');
    const justifiedOutOfScope = (movedEntry?.topLayer === 'Out of Scope / Assumptions'
      || relatedOutOfScopeEntry?.topLayer === 'Out of Scope / Assumptions')
      && hasScopeReductionJustification(movedBlock);
    if (audited.has(beforeEntry.title)) continue;
    if (!justifiedOutOfScope) {
      failures.push(`silent coverage regression detected for prior reviewed scenario: ${beforeEntry.path}`);
    }
  }

  return { ok: failures.length === 0, failures, warnings: [] };
}
