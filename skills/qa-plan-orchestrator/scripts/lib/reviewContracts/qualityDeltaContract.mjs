// Final-plan-promotion contract: validates the Phase 6 ## Final Layer Audit /
// ## Few-Shot Rewrite Applications / ## Verdict sections, topic-specific
// preservation claims, and (when before/after drafts are supplied) that a
// claimed rewrite actually changed the source fragment before an `accept`
// verdict is allowed. Extracted from qaPlanValidators.mjs (Batch 3B) —
// validateQualityDelta's topic-check block and diff-aware block are split
// into helpers to stay under the 50-line function limit.

import { normalizeContent, getSection, hasNonEmptyBullet } from '../qaPlanGrammar/qaPlanSectionGrammar.mjs';

// Rewrite rows can quote the source only (`"Old"`) or both source and target
// (`"Old" → "New"`, `"Old" -> "New"`). Only the SOURCE fragment should be
// checked for disappearance — the target text legitimately appears in the
// after draft and may also exist in the before draft as unrelated prior
// content, so treating it as a source would falsely block accept. Per-row
// extraction: take the LAST quoted string before an arrow separator if one
// is present (`source → target` or `... to "source" → "target"` patterns
// both yield the right source), otherwise the last quoted string on the line
// (the typical claim format keeps the source as the final quote on the row).
export function extractRewriteSourceFragments(fewShotsSection) {
  const fragments = [];
  const arrowRe = /\s+(?:→|->)\s+/;
  for (const rawLine of String(fewShotsSection || '').split('\n')) {
    const line = rawLine.trim();
    if (!line) continue;
    const arrowMatch = line.match(arrowRe);
    const head = arrowMatch ? line.slice(0, arrowMatch.index) : line;
    const headQuotes = [...head.matchAll(/"([^"]+)"/g)].map((m) => m[1]);
    if (headQuotes.length === 0) continue;
    // Last quoted string in the head is the source fragment — earlier quotes
    // in narrative phrases like `Applied rewrite to "X"` are also acceptable
    // as a single-quote source, which the same rule covers.
    fragments.push(headQuotes[headQuotes.length - 1]);
  }
  return fragments;
}

function collectQualityDeltaTopicFailures(content, options) {
  const failures = [];
  const topics = Array.isArray(options.deep_research_topics) ? options.deep_research_topics : [];
  const hasSupportingContext = Boolean(options.hasSupportingContext);
  const requireSupportDerived = hasSupportingContext;
  const requireWorkstation = topics.includes('report_editor_workstation_functionality');
  const requireLibraryVsWorkstation = topics.includes('report_editor_library_vs_workstation_gap');
  if (requireSupportDerived || requireWorkstation || requireLibraryVsWorkstation) {
    const text = normalizeContent(content).toLowerCase();
    if (requireSupportDerived && !text.includes('support-derived')) {
      failures.push('Quality delta must explicitly record preservation of support-derived scenarios.');
    }
    if (requireWorkstation && !text.includes('workstation')) {
      failures.push('Quality delta must explicitly record preservation of Workstation functionality scenarios.');
    }
    if (requireLibraryVsWorkstation && !text.includes('library-vs-workstation') && !text.includes('library vs workstation')) {
      failures.push('Quality delta must explicitly record preservation of Library-vs-Workstation gap scenarios.');
    }
  }
  return failures;
}

function collectQualityDeltaDiffFailures(options, verdict, fewShots) {
  const failures = [];
  const warnings = [];
  // Gap #4: diff-aware check — only when beforeContent + afterContent are provided
  const { beforeContent, afterContent } = options;
  if (typeof beforeContent === 'string' && typeof afterContent === 'string') {
    const verdictText = normalizeContent(verdict).toLowerCase();
    const isAccept = /^\s*-\s*accept\s*$/m.test(verdictText);

    // Hard fail: accept verdict with identical drafts
    if (isAccept && beforeContent === afterContent) {
      failures.push('Quality delta claims accept but before/after drafts are identical. No rewrites were applied.');
    }

    // Check quoted rewrite claims in ## Few-Shot Rewrite Applications.
    // BCIN-7624 regression: previously a warnings-only check, so phase6 could
    // ship `accept` while quoted rewrites remained verbatim. When the verdict
    // is `accept`, an unfulfilled rewrite claim is now a hard failure — the
    // round must be re-run with the stricter prompt rather than silently
    // proceeding with a self-contradicting plan.
    for (const fragment of extractRewriteSourceFragments(fewShots)) {
      const inBefore = beforeContent.includes(fragment);
      const inAfter = afterContent.includes(fragment);
      // If the SOURCE fragment appears in BOTH drafts unchanged, the claimed rewrite didn't happen
      if (inBefore && inAfter) {
        if (isAccept) {
          failures.push(
            `Rewrite claim for "${fragment}" blocks accept: fragment appears unchanged in both before and after drafts. Re-run phase6 with stricter rewrite instruction.`
          );
        } else {
          warnings.push(
            `Rewrite claim for "${fragment}" may not have been applied: fragment appears unchanged in both before and after drafts.`
          );
        }
      }
    }
  }
  return { failures, warnings };
}

export function validateQualityDelta(content) {
  const options = arguments[1] || {};
  const failures = [];
  const warnings = [];
  const finalLayerAudit = getSection(content, '## Final Layer Audit');
  const fewShots = getSection(content, '## Few-Shot Rewrite Applications');
  const verdict = getSection(content, '## Verdict');
  if (!hasNonEmptyBullet(finalLayerAudit)) {
    failures.push('Final Layer Audit is required.');
  }
  if (!hasNonEmptyBullet(fewShots)) {
    failures.push('Few-Shot Rewrite Applications are required.');
  }
  if (!hasNonEmptyBullet(verdict)) {
    failures.push('Verdict is required.');
  }

  failures.push(...collectQualityDeltaTopicFailures(content, options));

  if (options.requirePackBackedPreservation && !normalizeContent(content).toLowerCase().includes('pack-backed')) {
    failures.push('Quality delta must explicitly record preservation of pack-backed scenarios.');
  }

  const diffResult = collectQualityDeltaDiffFailures(options, verdict, fewShots);
  failures.push(...diffResult.failures);
  warnings.push(...diffResult.warnings);

  return { ok: failures.length === 0, failures, warnings };
}
