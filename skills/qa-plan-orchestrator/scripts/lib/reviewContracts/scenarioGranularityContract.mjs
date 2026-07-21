// Scenario-structure contract: validates that must_stand_alone scenario units
// stayed standalone and that required rewrite requests were actually resolved
// (title/body changed, not a no-op) with problem-type-specific follow-up
// checks. Extracted from qaPlanValidators.mjs (Batch 3B) — the original
// validateScenarioGranularity body exceeded the 50-line function limit, so
// its two accumulation loops are split into per-item helpers that return a
// failure list, preserving the exact push order of the original inline loops.

import { getSection } from '../qaPlanGrammar/qaPlanSectionGrammar.mjs';
import { extractScenarioRows, parseScenarioIdCell } from '../qaPlanGrammar/qaPlanTableGrammar.mjs';
import { GENERIC_EXPECTED_RESULT_PHRASES } from './executableStepsWordingLists.mjs';
import {
  parseScenarioUnits,
  findScenarioBlockByTitle,
  parseRewriteRequests,
  parseReviewDeltaRows,
  isNoOpChangeSummary,
} from '../promptDrafting/draftScenarioEntries.mjs';

function validateMustStandAloneUnit(unit, mappingByScenarioId, draftContent) {
  const failures = [];
  const rows = mappingByScenarioId.get(unit.scenarioId) || [];
  if (rows.length === 0) {
    failures.push(`Missing standalone mapping for must_stand_alone scenario unit: ${unit.scenarioId}`);
    return failures;
  }

  for (const row of rows) {
    if (!['standalone', 'explicit_exclusion'].includes(row.resolutionType)) {
      failures.push(
        `must_stand_alone scenario unit ${unit.scenarioId} must use standalone or explicit_exclusion resolution, got ${row.resolutionType || 'none'}`
      );
    }
    if (row.scenarioIds.length !== 1) {
      failures.push(
        `must_stand_alone scenario unit ${unit.scenarioId} is merged with other scenario ids in mapping row: ${row.scenarioIds.join(', ')}`
      );
    }
    if (row.resolutionType === 'explicit_exclusion') {
      continue;
    }

    const block = findScenarioBlockByTitle(draftContent, row.draftScenarioTitle);
    if (!block) {
      failures.push(`Draft scenario block not found for mapped title: ${row.draftScenarioTitle}`);
      continue;
    }
    const lowerBlock = block.toLowerCase();
    const genericPhrase = GENERIC_EXPECTED_RESULT_PHRASES.find((phrase) => lowerBlock.includes(phrase));
    if (genericPhrase) {
      failures.push(
        `Mapped draft scenario for ${unit.scenarioId} uses generic expected-result wording: ${genericPhrase}`
      );
    }
  }
  return failures;
}

function collectRewriteRequestBaseFailures(request, delta) {
  const failures = [];
  if (delta.status !== 'resolved') {
    failures.push(`Required rewrite request ${request.requestId} is not resolved in review delta.`);
  }
  const titleChanged = String(delta.oldScenarioTitle || '').trim() !== String(delta.newScenarioTitles || '').trim();
  if (!titleChanged && isNoOpChangeSummary(delta.changeSummary)) {
    failures.push(`Required rewrite request ${request.requestId} is marked resolved but review delta records no material change.`);
  }
  return { failures, titleChanged };
}

function collectSplitRequiredFailures(request, mappedRows, titleChanged) {
  const failures = [];
  if (!titleChanged) {
    failures.push(`split_required request ${request.requestId} did not rename or split the affected scenario titles.`);
  }
  const mergedRows = mappedRows.filter((row) => row.scenarioIds.length > 1);
  if (mergedRows.length > 0) {
    failures.push(`split_required request ${request.requestId} still maps multiple scenario ids into one testcase.`);
  }
  return failures;
}

function collectExpectedResultTooVagueFailures(request, mappedRows, draftContent) {
  const failures = [];
  for (const row of mappedRows.filter((row) => row.resolutionType !== 'explicit_exclusion')) {
    const block = findScenarioBlockByTitle(draftContent, row.draftScenarioTitle);
    if (!block) {
      failures.push(`Required rewrite request ${request.requestId} references a draft scenario that was not found: ${row.draftScenarioTitle}`);
      continue;
    }
    const genericPhrase = GENERIC_EXPECTED_RESULT_PHRASES.find((phrase) => block.toLowerCase().includes(phrase));
    if (genericPhrase) {
      failures.push(`expected_result_too_vague request ${request.requestId} still contains generic wording: ${genericPhrase}`);
    }
  }
  return failures;
}

function collectMissingVisibleOutcomeFailures(request, mappedRows, draftContent) {
  const failures = [];
  for (const row of mappedRows.filter((row) => row.resolutionType !== 'explicit_exclusion')) {
    const block = findScenarioBlockByTitle(draftContent, row.draftScenarioTitle);
    if (!block || !/(Expected:|expected:)/.test(block)) {
      failures.push(`missing_visible_outcome request ${request.requestId} still lacks an observable expected result.`);
    }
  }
  return failures;
}

function validateRewriteRequestForGranularity(request, { reviewDeltaByRequestId, mappingRows, draftContent }) {
  const delta = reviewDeltaByRequestId.get(request.requestId);
  const mappedRows = mappingRows.filter((row) => row.scenarioIds.some((id) => request.scenarioIds.includes(id)));
  if (!delta) {
    return [`Missing review-delta row for required rewrite request: ${request.requestId}`];
  }
  const { failures: baseFailures, titleChanged } = collectRewriteRequestBaseFailures(request, delta);
  const failures = [...baseFailures];

  if (request.problemType === 'split_required') {
    failures.push(...collectSplitRequiredFailures(request, mappedRows, titleChanged));
    return failures;
  }
  if (request.problemType === 'expected_result_too_vague') {
    failures.push(...collectExpectedResultTooVagueFailures(request, mappedRows, draftContent));
    return failures;
  }
  if (request.problemType === 'missing_visible_outcome') {
    failures.push(...collectMissingVisibleOutcomeFailures(request, mappedRows, draftContent));
    return failures;
  }
  if (request.problemType === 'missing_source_traceability' && mappedRows.length === 0) {
    failures.push(`missing_source_traceability request ${request.requestId} has no scenario mappings in the coverage ledger.`);
  }
  return failures;
}

export function validateScenarioGranularity(
  scenarioUnitsContent,
  coverageLedgerContent,
  draftContent,
  reviewRewriteRequestsContent = '',
  reviewDeltaContent = ''
) {
  const failures = [];
  const scenarioUnits = parseScenarioUnits(scenarioUnitsContent);
  if (scenarioUnits.length === 0) {
    failures.push('## Scenario Units must contain at least one scenario row.');
  }
  const mappingSection = getSection(coverageLedgerContent, '## Scenario Mapping Table');
  const mappingRows = extractScenarioRows(mappingSection).map((cells) => ({
    scenarioIds: parseScenarioIdCell(cells[0]),
    draftSection: cells[1],
    draftScenarioTitle: cells[2],
    resolutionType: cells[3],
    status: cells[4],
  }));

  const mustStandAloneUnits = scenarioUnits.filter((unit) => unit.mergePolicy === 'must_stand_alone');
  const mappingByScenarioId = new Map();
  for (const row of mappingRows) {
    for (const scenarioId of row.scenarioIds) {
      if (!mappingByScenarioId.has(scenarioId)) mappingByScenarioId.set(scenarioId, []);
      mappingByScenarioId.get(scenarioId).push(row);
    }
  }

  for (const unit of mustStandAloneUnits) {
    failures.push(...validateMustStandAloneUnit(unit, mappingByScenarioId, draftContent));
  }

  const rewriteRequests = parseRewriteRequests(reviewRewriteRequestsContent);
  const reviewDeltaRows = parseReviewDeltaRows(reviewDeltaContent);
  const reviewDeltaByRequestId = new Map(reviewDeltaRows.map((row) => [row.requestId, row]));

  for (const request of rewriteRequests.filter((item) => String(item.status || '').trim().match(/^(required|resolved|open)$/i))) {
    failures.push(...validateRewriteRequestForGranularity(request, { reviewDeltaByRequestId, mappingRows, draftContent }));
  }

  return { ok: failures.length === 0, failures, warnings: [] };
}
