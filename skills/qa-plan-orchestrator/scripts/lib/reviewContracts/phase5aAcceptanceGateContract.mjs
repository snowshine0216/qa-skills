// Final-plan-promotion contract: the phase5a round-progression check and
// accept-verdict gate — an `accept` verdict is refused while any of
// coverage-preservation, round-integrity, blocking-request, pack-backed-row,
// acceptance-criteria, or advisory-findings resolution remains outstanding.
// Extracted from qaPlanValidators.mjs (Batch 3B) — validatePhase5aAcceptanceGate's
// blocking-checks block and advisory-gate block are split into helpers to
// stay under the 50-line function limit.

import { getSection } from '../qaPlanGrammar/qaPlanSectionGrammar.mjs';
import { parseDisposition } from '../qaPlanGrammar/qaPlanTextMatching.mjs';
import { parseCoveragePreservationRows } from '../coveragePreservation/coveragePreservationContract.mjs';
import { getAdvisorySection, parseAdvisoryFindings, extractResolvedAdvisoryIds } from '../qaPlanGrammar/advisoryStatusGrammar.mjs';

export function parseRoundFromDraftPath(path) {
  const match = String(path || '').match(/_r(\d+)(?:_repair_a\d+)?\.md$/);
  return match ? Number(match[1]) : 0;
}

// NOTE: validateRoundProgression depends on syncTaskDraftState having run first.
// After the Gap #3 fix, task[phaseId + '_round'] is the orchestrator-owned value
// during rerun (syncTaskDraftState preserves it instead of inflating from filesystem).
export function validateRoundProgression({ task = {}, phaseId, producedDraftPath, expectedDraftPath = '', allowCurrentRoundReplay = false }) {
  const failures = [];
  const priorRound = Number(task?.[`${phaseId}_round`] || 0);
  const producedRound = parseRoundFromDraftPath(producedDraftPath);
  // Gap #3: use orchestrator-owned rerun_active_for_phase as the authoritative predicate.
  // Fall back to return_to_phase for backward compatibility when rerun_active_for_phase is not set.
  const rerunActiveForPhase = String(task?.rerun_active_for_phase || '').trim().toLowerCase();
  const rerunRequested = rerunActiveForPhase
    ? rerunActiveForPhase === phaseId
    : String(task?.return_to_phase || '').trim().toLowerCase() === phaseId;

  // During rerun, derive latestDraftRound from task state (orchestrator-owned), not from filesystem path.
  const latestDraftRound = rerunRequested && rerunActiveForPhase === phaseId
    ? priorRound
    : (task?.latest_draft_phase === phaseId
      ? parseRoundFromDraftPath(task?.latest_draft_path)
      : 0);

  const expectedRound = parseRoundFromDraftPath(expectedDraftPath);

  if (producedRound === 0) {
    failures.push(`Unable to determine round number for ${phaseId} draft: ${producedDraftPath}`);
  }
  if (expectedRound > 0 && producedRound !== expectedRound) {
    failures.push(`${phaseId} produced r${producedRound} but the manifest requested r${expectedRound}`);
  }
  if (rerunRequested && priorRound > 0 && producedRound <= priorRound &&
      !(allowCurrentRoundReplay && producedRound === priorRound)) {
    failures.push(`${phaseId} rerun reused r${producedRound} instead of advancing beyond r${priorRound}`);
  } else if (rerunRequested && producedRound < 2) {
    failures.push(`${phaseId} rerun reused r${producedRound} instead of advancing beyond r1`);
  } else if (!rerunRequested && priorRound > 0 && latestDraftRound > 0 && producedRound < latestDraftRound) {
    failures.push(`${phaseId} rerun reused r${producedRound} instead of advancing beyond r${priorRound}`);
  }
  if (latestDraftRound > 0 && producedRound < latestDraftRound) {
    failures.push(`${phaseId} draft points backward from r${latestDraftRound} to r${producedRound}`);
  }

  return { ok: failures.length === 0, failures, warnings: [] };
}

function collectAcceptGateBlockingFailures(verdict, { unresolvedCoverageRows, roundIntegrityFailures, options }) {
  const failures = [];
  if (verdict === 'accept' && unresolvedCoverageRows.length > 0) {
    failures.push(
      `Phase 5a cannot return accept while coverage-preservation items remain rewrite_required: ${unresolvedCoverageRows.map((row) => row.renderedPlanPath).join(', ')}`
    );
  }
  if (verdict === 'accept' && roundIntegrityFailures.length > 0) {
    failures.push(
      `Phase 5a cannot return accept while round-integrity findings remain unresolved: ${roundIntegrityFailures.join('; ')}`
    );
  }
  if (verdict === 'accept' && Array.isArray(options.unsatisfiedBlockingRequirements) && options.unsatisfiedBlockingRequirements.length > 0) {
    failures.push(
      `Phase 5a cannot return accept while blocking request requirements remain unsatisfied: ${options.unsatisfiedBlockingRequirements.join(', ')}`
    );
  }
  if (verdict === 'accept' && Array.isArray(options.unresolvedPackRows) && options.unresolvedPackRows.length > 0) {
    failures.push(
      `Phase 5a cannot return accept while required pack-backed rows remain unmapped: ${options.unresolvedPackRows.map((row) => row.knowledge_pack_row_id || row.row_id).join(', ')}`
    );
  }
  if (verdict === 'accept' && Array.isArray(options.unmappedAcIds) && options.unmappedAcIds.length > 0) {
    failures.push(
      `Phase 5a cannot return accept while acceptance criteria remain unmapped: ${options.unmappedAcIds.join(', ')}`
    );
  }
  if (verdict === 'accept' && Array.isArray(options.foundationalReadinessFailures) && options.foundationalReadinessFailures.length > 0) {
    failures.push(
      `Phase 5a cannot return accept until foundational readiness passes: ${options.foundationalReadinessFailures.join('; ')}`
    );
  }
  return failures;
}

function collectAcceptGateAdvisoryFailures(verdict, reviewNotesContent, reviewDeltaContent) {
  const failures = [];
  // Advisory gate: all AF-* findings from review_notes must have terminal-status entries in review_delta.
  // Gate fires only on `accept` — `return phase5a` does not require advisory resolution yet.
  if (verdict === 'accept') {
    const advisoryFindings = parseAdvisoryFindings(reviewNotesContent);
    const advisorySection = getAdvisorySection(reviewDeltaContent);
    const { resolved: resolvedIds, failures: validationFailures } = extractResolvedAdvisoryIds(advisorySection);

    // Add validation failures first
    if (validationFailures.length > 0) {
      failures.push(...validationFailures);
    }

    const unresolved = advisoryFindings.filter((f) => !resolvedIds.has(f.findingId));
    if (unresolved.length > 0) {
      failures.push(
        `Phase 5a cannot return accept while advisory findings remain unresolved in ## Advisory Findings Resolution or ## Non-Blocking Findings Resolution: ${unresolved.map((f) => f.findingId).join(', ')}`
      );
    }
  }
  return failures;
}

export function validatePhase5aAcceptanceGate(reviewNotesContent, reviewDeltaContent, roundIntegrityFailures = [], options = {}) {
  const failures = [];
  const verdictSection = getSection(reviewDeltaContent, '## Verdict After Refactor');
  const { values } = parseDisposition(verdictSection, ['accept', 'return phase5a']);
  const verdict = values[0] || '';
  const unresolvedCoverageRows = parseCoveragePreservationRows(reviewNotesContent)
    .filter((row) => row.disposition === 'rewrite_required');

  failures.push(...collectAcceptGateBlockingFailures(verdict, { unresolvedCoverageRows, roundIntegrityFailures, options }));
  failures.push(...collectAcceptGateAdvisoryFailures(verdict, reviewNotesContent, reviewDeltaContent));

  return { ok: failures.length === 0, failures, warnings: [] };
}
