// Journey-synthesis contract: parses the ## Journey Synthesis Table, enforces
// the end-to-end minimum (at least one EndToEnd journey with an observable
// result, or an equivalent executable hierarchy / explicit non-user-facing
// justification), and preserves the table verbatim across phase transitions.
// Extracted from qaPlanValidators.mjs (Batch 3B) — validateE2EMinimum's
// hasEndToEnd branch is split into collectEndToEndJourneyIssues to keep the
// main function under the 50-line limit.

import { normalizeContent, getSection, getTopLevelBulletSection } from '../qaPlanGrammar/qaPlanSectionGrammar.mjs';
import { bulletLines, bulletIndent, scenarioBlocks } from '../qaPlanGrammar/qaPlanBulletGrammar.mjs';
import { validateXMindMarkHierarchy } from './executableStepsContract.mjs';
import { groupStaleChainTitlesByRow } from './journeySync.mjs';
import { auditedRemovals } from '../coveragePreservation/coveragePreservationAudit.mjs';

export function parseJourneySynthesisTableRows(sectionContent) {
  const rows = [];
  for (const line of String(sectionContent || '').split('\n')) {
    const trimmed = line.trim();
    if (!trimmed.startsWith('|')) continue;
    const cells = trimmed.split('|').slice(1, -1).map((c) => c.trim());
    if (cells.every((c) => /^[-:]+$/.test(c))) continue;
    if (cells[0] === 'journey_name') continue;
    if (cells.length < 1) continue;
    const [journey_name = '', happy_path_chain = '', interruption_chain = '', recovery_chain = '', evidence_source = ''] = cells;
    const na_justification = cells.length > 5 ? cells.slice(5).join(' | ') : '';
    rows.push({ journey_name, happy_path_chain, interruption_chain, recovery_chain, evidence_source, na_justification });
  }
  return rows;
}

function collectEndToEndJourneyIssues(content, e2eSection, options) {
  const failures = [];
  const warnings = [];
  const missingExpectedScenarios = scenarioBlocks(e2eSection).filter((block) => {
    const bullets = bulletLines(block);
    return !bullets.some((line) => bulletIndent(line) >= 16);
  });
  if (missingExpectedScenarios.length > 0) {
    failures.push('Each EndToEnd journey must include an observable completion/result condition.');
  }

  // Advisory: journey-type diversity check — match descriptor lines only (keyword must be the
  // leading text of the bullet label) to avoid false positives from body prose.
  // Accepts both legacy form (`HappyPath` / `Interruption` / `ErrorRecovery`) and the bracketed
  // form documented in references/e2e-coverage-rules.md (`[happy-path]` / `[interruption]` /
  // `[error-recovery]`). Either form satisfies the diversity check.
  const e2eLines = e2eSection.split('\n');
  // Word-boundary anchor uses lookahead so `]` (non-word) → space (non-word)
  // still terminates the bracketed labels cleanly.
  const labelEnd = '(?=\\s|$)';
  const hasHappyPath = e2eLines.some((l) => new RegExp(`^\\s*[-*]\\s*(<P\\d+>\\s*)?(Happy[ -]?Path|\\[happy-path\\])${labelEnd}`, 'i').test(l));
  const hasInterruption = e2eLines.some((l) => new RegExp(`^\\s*[-*]\\s*(<P\\d+>\\s*)?(Interruption|\\[interruption\\])${labelEnd}`, 'i').test(l));
  const hasErrorRecovery = e2eLines.some((l) => new RegExp(`^\\s*[-*]\\s*(<P\\d+>\\s*)?(Error[ -]?Recovery|\\[error-recovery\\])${labelEnd}`, 'i').test(l));
  const journeyTypeCount = [hasHappyPath, hasInterruption, hasErrorRecovery].filter(Boolean).length;
  if (journeyTypeCount < 3) {
    if (options.requireJourneySynthesisTable) {
      const tableSection = getSection(content, '## Journey Synthesis Table');
      const tableRows = parseJourneySynthesisTableRows(tableSection);
      if (tableRows.length === 0) {
        failures.push('Journey Synthesis Table is required for user-facing plans when fewer than 3 journey types are covered in the EndToEnd section.');
      } else {
        warnings.push('EndToEnd section does not cover all 3 recommended journey types. Journey Synthesis Table present with N/A justification — advisory only.');
      }
    } else {
      warnings.push(
        'EndToEnd section does not cover all 3 recommended journey types (happy path, interruption, error-recovery). Consider adding missing journey types.'
      );
    }
  }
  return { failures, warnings };
}

export function validateE2EMinimum(content, options = {}) {
  const { featureClassification = 'user_facing' } = options;
  const failures = [];
  const warnings = [];
  const e2eSection = getTopLevelBulletSection(content, '- EndToEnd');
  const hasEndToEnd = normalizeContent(content).includes('\n- EndToEnd');
  const xmindHierarchy = validateXMindMarkHierarchy(content);
  const deepBullets = bulletLines(content).filter((line) => bulletIndent(line) >= 12);
  if (featureClassification === 'user_facing' && !hasEndToEnd) {
    if (!xmindHierarchy.ok || deepBullets.length === 0) {
      failures.push('User-facing plans must include an end-to-end journey or equivalent executable XMindMark hierarchy.');
    }
  }
  if (featureClassification === 'user_facing' && hasEndToEnd) {
    const result = collectEndToEndJourneyIssues(content, e2eSection, options);
    failures.push(...result.failures);
    warnings.push(...result.warnings);
  }
  if (featureClassification === 'non_user_facing' && !hasEndToEnd) {
    const outOfScopeSection = getTopLevelBulletSection(content, '- Out of Scope / Assumptions');
    const hasReason = /non[- ]user[- ]facing|not user[- ]facing|background|system|admin/i.test(outOfScopeSection);
    if (!hasReason) {
      failures.push('Non-user-facing plans without EndToEnd must explicitly justify the omission in Out of Scope / Assumptions.');
    }
  }
  return { ok: failures.length === 0, failures, warnings };
}

export function validateJourneySynthesisTablePresent(content, { featureClassification = 'user_facing' } = {}) {
  if (featureClassification === 'non_user_facing') return { ok: true, failures: [], warnings: [] };
  const section = getSection(content, '## Journey Synthesis Table');
  if (!section) {
    return { ok: false, failures: ['## Journey Synthesis Table section is required for user-facing features.'], warnings: [] };
  }
  const rows = parseJourneySynthesisTableRows(section);
  if (rows.length === 0) {
    return { ok: false, failures: ['## Journey Synthesis Table must contain at least one data row.'], warnings: [] };
  }
  return { ok: true, failures: [], warnings: [] };
}

export function validateJourneySynthesisTablePreservation(beforeContent, afterContent, options = {}) {
  const failures = [];
  const warnings = [];
  const beforeSection = getSection(beforeContent, '## Journey Synthesis Table');
  const afterSection = getSection(afterContent, '## Journey Synthesis Table');

  if (!beforeSection && !afterSection) return { ok: true, failures, warnings };
  if (!beforeSection && afterSection) return { ok: true, failures, warnings };

  if (beforeSection && !afterSection) {
    failures.push('## Journey Synthesis Table was removed — table must be preserved verbatim through phase transitions.');
    return { ok: false, failures, warnings };
  }

  const beforeRows = parseJourneySynthesisTableRows(beforeSection);
  const afterRows = parseJourneySynthesisTableRows(afterSection);
  const audited = auditedRemovals(options.auditSidecar);
  if (afterRows.length < beforeRows.length && audited.size === 0) {
    failures.push(`Journey Synthesis Table row count decreased from ${beforeRows.length} to ${afterRows.length} — rows must not be deleted.`);
    return { ok: false, failures, warnings };
  }

  for (const row of groupStaleChainTitlesByRow(afterContent)) {
    const segments = row.staleSegments
      .map((seg) => {
        const hint = seg.suggestion ? ` — did you mean "${seg.suggestion}"?` : ' — no close match found';
        return `  - ${seg.chainKind}: "${seg.missingTitle}"${hint}`;
      })
      .join('\n');
    const journeyLabel = row.journey_name ? ` ("${row.journey_name}")` : '';
    const count = row.staleSegments.length;
    const plural = count === 1 ? '' : 's';
    failures.push(
      `Journey Synthesis Table row ${row.rowIndex + 1}${journeyLabel} has ${count} stale chain reference${plural}; each segment must be a verbatim scenario title from the current draft (see references/journey-synthesis-contract.md):\n${segments}`,
    );
  }

  return { ok: failures.length === 0, failures, warnings };
}
