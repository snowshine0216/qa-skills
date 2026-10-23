import { readFile } from 'node:fs/promises';
import { expect, it } from 'vitest';
import { parseRun } from '../../parseRun.mjs';

const filePath = '/fixture/test-results.md';
const golden = await readFile(new URL('../fixtures/run-golden/test-results.md', import.meta.url), 'utf8');

it('reads the prototype run as plain data, preserving raw rows and case context', () => {
  const run = parseRun({ text: golden, filePath });
  expect(run.header).toMatchObject({ timestamp: '2026-10-23 14:05', env: 'https://<env>/MicroStrategyLibrary/',
    build: '26.08.0012', project: 'Tutorial', browser: 'Chrome 141', user: 'QA_USER_AUTHOR (env var)',
    runner: 'grok (native)', tester: 'QA-Test bot', plan: { target: '../../test-plan.md', statusAtRun: 'approved' } });
  expect(run.header).not.toHaveProperty('model');
  expect(run.runState).toMatchObject({ status: 'finished', detail: '15:12' });
  expect(run.summary.at(-1)).toMatchObject({ priority: 'All', pass: 9, fail: 2, blocked: 1, notRun: 1, total: 13 });
  expect(run.exitCriteria).toContain('**not met**');
  expect(run.results).toHaveLength(13);
  expect(run.results[5]).toMatchObject({ case: 'TC-06', priority: 'P1', category: 'Functional / Type and subtype labels', result: 'fail' });
  expect(run.results[5].rawCells[3]).toBe('**fail**');
  expect(golden.split('\n')[run.results[5].source.line - 1]).toBe(run.results[5].rawLine);
  expect(run.findings).toHaveLength(5);
  expect(run.findings[3].kind).toBe('setup');
  expect(run.testObjects[4]).toMatchObject({ object: 'FLD_OB_TYPES', planStatus: 'to-create (unverified)' });
  expect(run.defectCandidates[0]).toMatchObject({ id: 'DC-1', severity: 'Major', verdict: '', reason: '', jira: '' });
  expect(run.automationCandidates).toHaveLength(8);
  expect(run.notes).toContain('Python-enabled');
});
