import { it, expect } from 'vitest'

import { parsePrImpactMd } from '../lib/parse_pr_impact_md.mjs';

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
