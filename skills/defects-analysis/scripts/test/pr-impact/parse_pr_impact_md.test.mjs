import { it, expect } from 'vitest'

import { parsePrImpactMd } from '../../lib/pr-impact/parse_pr_impact_md.mjs';

it('extracts PR number from heading', () => {
  const result = parsePrImpactMd('# PR Impact Analysis: #22621');
  expect(result.number).toBe(22621);
});

it('extracts repository from github pull request url', () => {
  const result = parsePrImpactMd(
    'Reference: https://github.com/mstr-kiai/web-dossier/pull/22621',
  );
  expect(result.repository).toBe('mstr-kiai/web-dossier');
  expect(result.number).toBe(22621);
});

it('extracts title from metadata table row', () => {
  const result = parsePrImpactMd('| **Title** | BCIN-7751; some title |');
  expect(result.title).toBe('BCIN-7751; some title');
});

it('extracts linked jira key array from markdown links', () => {
  const result = parsePrImpactMd(
    'Linked Jira: [BCIN-7751](https://example.atlassian.net/browse/BCIN-7751) and [BCIN-7788](https://example.atlassian.net/browse/BCIN-7788)',
  );
  expect(result.linked_jira).toEqual(['BCIN-7751', 'BCIN-7788']);
});

it('extracts merged_at from metadata table row', () => {
  const result = parsePrImpactMd('| **Merged At** | 2026-03-23T07:39:53Z |');
  expect(result.merged_at).toBe('2026-03-23');
});

it('returns risk_note as first substantial paragraph after description heading', () => {
  const result = parsePrImpactMd(`
# PR Impact Analysis: #22621

## Description

Short note.

This PR fixes export error handling in authoring mode. High risk due to broad catch block.

Later paragraph that should not be selected.
`);

  expect(
    result.risk_note).toBe('This PR fixes export error handling in authoring mode. High risk due to broad catch block.');
});

it('returns empty object gracefully on empty input', () => {
  expect(parsePrImpactMd('')).toEqual({});
  expect(parsePrImpactMd(null)).toEqual({});
});

// --- risk classification -------------------------------------------------
// parsePrImpactMd and summarizePrImpacts both parse pr-N_impact.md. They must
// not disagree about risk: the report and the phase-4 summary are read side by
// side, and a contradiction between them is indistinguishable from a real
// difference in assessment.

it('reads an explicitly labelled rating', () => {
  const md = ['# PR Impact Analysis: #100', '', '### QA Regression Risk', '**Rating: High**'].join('\n');
  expect(parsePrImpactMd(md).risk_level).toBe('HIGH');
});

it('does not invent HIGH from prose that merely mentions high risk', () => {
  const md = [
    '# PR Impact Analysis: #101',
    '',
    '## Description',
    'This is a small refactor with no high risk areas touched. Rating: Low',
  ].join('\n');
  expect(parsePrImpactMd(md).risk_level).toBe('LOW');
});

it('does not invent HIGH from an incidental p0 mention', () => {
  const md = [
    '# PR Impact Analysis: #102',
    '',
    '## Description',
    'Backports the fix that shipped in the p0 hotfix train last month.',
  ].join('\n');
  expect(parsePrImpactMd(md).risk_level).toBe('MEDIUM');
});

it('agrees with summarizePrImpacts on the same document', async () => {
  const { parseRiskLevel } = await import('../../lib/pr-impact/summarize_pr_impacts.mjs');
  const documents = [
    '# PR Impact Analysis: #200\n\n### QA Regression Risk\n**Rating: High**',
    '# PR Impact Analysis: #201\n\nRisk Level: Critical',
    '# PR Impact Analysis: #202\n\nRating: Low',
    '# PR Impact Analysis: #203\n\nNo rating stated anywhere in this document body.',
    '# PR Impact Analysis: #204\n\nA small change with no high risk areas touched.',
  ];
  for (const md of documents) {
    expect(parsePrImpactMd(md).risk_level).toBe(parseRiskLevel(md));
  }
});

it('reads the heading form the pipeline actually emits', () => {
  // Shape taken from output/defects-analysis/BCIN-976/context/prs/pr-8_impact.md
  const md = [
    '# PR #22668 — QA Regression Risk Analysis',
    '',
    '## 3. QA Regression Risk Level',
    '',
    '**LOW**',
  ].join('\n');
  expect(parsePrImpactMd(md).risk_level).toBe('LOW');
});
