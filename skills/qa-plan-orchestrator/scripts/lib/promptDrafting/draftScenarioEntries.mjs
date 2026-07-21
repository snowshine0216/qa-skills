// Scenario-structure contract: parses a draft's bullet hierarchy into
// scenario entries (title/topLayer/subcategory/ancestors/block) and the
// small row-parsers (scenario units, rewrite requests, review-delta rows)
// that reference them. Extracted from qaPlanValidators.mjs (Batch 3B).

import { normalizeContent, getSection } from '../qaPlanGrammar/qaPlanSectionGrammar.mjs';
import { extractTableRows, parseScenarioIdCell } from '../qaPlanGrammar/qaPlanTableGrammar.mjs';
import { bulletIndent, scenarioBlocks } from '../qaPlanGrammar/qaPlanBulletGrammar.mjs';

// P1b pre-landing fix: was trailing-only (`/\s*<P\d+>\s*$/i`), but production plans
// (task 5.4b) put the <P#> tag LEADING the scenario text — a title's tag survived
// into parseDraftScenarioEntries' `.title`/`.path`, so a P1→P2 re-prioritization with
// no other rename changed the comparison key and could false-fail
// validateDraftCoveragePreservation as a "silent coverage regression". Position-
// agnostic now (mirrors refine.mjs's PRIORITY_TAG_RE) — anchored at either end (a
// mid-string "<P1>" inside prose is never a tag); leading wins if a line somehow
// carries both, trailing left in place (same precedent as refine.mjs).
const PRIORITY_TAG_RE = /^\s*<P\d+>\s*|\s*<P\d+>\s*$/i;

function stripPriorityTag(text) {
  return String(text || '').replace(PRIORITY_TAG_RE, '').trim();
}

export function parseDraftScenarioEntries(content) {
  const lines = normalizeContent(content).split('\n');
  const entries = [];
  const ancestorStack = [];
  let currentScenario = null;

  for (const line of lines) {
    if (!/^\s*[-*] /.test(line)) {
      if (currentScenario) currentScenario.lines.push(line);
      continue;
    }
    const indent = bulletIndent(line);
    const label = stripPriorityTag(line.replace(/^\s*[-*]\s+/, ''));
    if (currentScenario && indent <= currentScenario.indent) {
      entries.push(finalizeScenarioEntry(currentScenario));
      currentScenario = null;
    }

    if (currentScenario && indent > currentScenario.indent) {
      currentScenario.lines.push(line);
      continue;
    }

    while (ancestorStack.length > 0 && ancestorStack[ancestorStack.length - 1].indent >= indent) {
      ancestorStack.pop();
    }

    if (/<P\d+>/i.test(line)) {
      currentScenario = {
        indent,
        ancestors: ancestorStack.map((item) => item.title),
        title: label,
        lines: [line],
      };
      continue;
    }

    ancestorStack.push({ indent, title: label });
  }

  if (currentScenario) {
    entries.push(finalizeScenarioEntry(currentScenario));
  }

  return entries;
}

export function finalizeScenarioEntry(entry) {
  const topLayer = entry.ancestors[0] || '';
  const subcategory = entry.ancestors.length > 1
    ? entry.ancestors[1]
    : entry.ancestors[0] || '';
  return {
    topLayer,
    subcategory,
    ancestors: entry.ancestors,
    title: entry.title,
    path: [...entry.ancestors, entry.title].filter(Boolean).join(' > '),
    block: entry.lines.join('\n'),
  };
}

export function parseScenarioUnits(content) {
  const section = getSection(content, '## Scenario Units');
  const rows = extractTableRows(section, 9);
  return rows.map((cells) => ({
    scenarioId: cells[0],
    familyId: cells[1],
    title: cells[2],
    trigger: cells[3],
    visibleOutcome: cells[4],
    recommendedSection: cells[5],
    priority: cells[6],
    sourceArtifacts: cells[7],
    mergePolicy: cells[8],
  }));
}

export function findScenarioBlockByTitle(draftContent, title) {
  const normalizedTitle = String(title || '').trim().toLowerCase();
  return scenarioBlocks(draftContent).find((block) => {
    const firstLine = block.split('\n')[0]?.toLowerCase() || '';
    return firstLine.includes(normalizedTitle);
  }) || '';
}

export function parseRewriteRequests(content) {
  const section = getSection(content, '## Rewrite Requests');
  const rows = extractTableRows(section, 5);
  return rows.map((cells) => ({
    requestId: cells[0],
    scenarioIds: parseScenarioIdCell(cells[1]),
    problemType: cells[2],
    requiredAction: cells[3],
    status: cells[4],
  }));
}

export function parseReviewDeltaRows(content) {
  const section = getSection(content, '## Blocking Findings Resolution');
  const rows = extractTableRows(section, 5);
  return rows.map((cells) => ({
    requestId: cells[0],
    oldScenarioTitle: cells[1],
    newScenarioTitles: cells[2],
    changeSummary: cells[3],
    status: cells[4],
  }));
}

export function isNoOpChangeSummary(text) {
  return /\b(no change|unchanged|same as before|no-op)\b/i.test(String(text || '').trim());
}
