import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
import { approvedAutomationRows, readRun, realDefectRows, validateRunDir } from '../../../../../lib/qa-plans/readRun.mjs';

const fixtureDir = fileURLToPath(new URL('./fixtures/readable-run', import.meta.url));
const findingTemplate = await readFile(new URL('../../../references/finding-template.md', import.meta.url), 'utf8');
const resultsTemplate = await readFile(new URL('../../../references/results-template.md', import.meta.url), 'utf8');
const executionRules = await readFile(new URL('../../../references/execution-rules.md', import.meta.url), 'utf8');
const skill = await readFile(new URL('../../../SKILL.md', import.meta.url), 'utf8');

async function copyFixture() {
  const dir = await mkdtemp(join(tmpdir(), 'qa-test-run-reproduction-'));
  await cp(fixtureDir, dir, { recursive: true });
  return { dir, cleanup: () => rm(dir, { recursive: true, force: true }) };
}

it('keeps suspected, intermittent, tool, blocker, and excluded findings out of the defect candidate gate', async () => {
  const run = await readRun(fixtureDir);
  expect(run.findings.map(row => row.kind)).toEqual([
    'product (confirmed)', 'product (suspected)', 'product (intermittent)', 'tool', 'blocker', 'excluded',
  ]);
  expect(run.defectCandidates.map(row => row.finding)).toEqual(['[I-01](findings/issues/I-01.md)']);
  expect(realDefectRows(run)).toEqual([]);
  expect(run.automationCandidates.map(row => [row.case, row.priority, row.approve, row.spec])).toEqual([
    ['TC-01', 'P0', '', ''], ['TC-04', 'P0', '', ''],
  ]);
  expect(approvedAutomationRows(run)).toEqual([]);
});

it('passes run validation as the reference example of a readable run', async () => {
  expect(await validateRunDir(fixtureDir)).toMatchObject({ ok: true, problems: [] });
});

it('rejects a confirmed issue that was only seen once', async () => {
  const { dir, cleanup } = await copyFixture();
  try {
    const path = join(dir, 'findings/issues/I-01.md');
    await writeFile(path, (await readFile(path, 'utf8')).replace('Seen: 3 of 3', 'Seen: 1 of 3'));
    const result = await validateRunDir(dir);
    expect(result.ok).toBe(false);
    expect(result.problems.map(item => item.problem)).toEqual(expect.arrayContaining([expect.stringMatching(/^confirmed-gate/)]));
  } finally {
    await cleanup();
  }
});

it('opens Jira handoff only after a human marks a confirmed candidate real', async () => {
  const { dir, cleanup } = await copyFixture();
  try {
    const path = join(dir, 'test-results.md');
    await writeFile(path, (await readFile(path, 'utf8')).replace(
      '| DC-01 | [I-01](findings/issues/I-01.md) | High | | | |',
      '| DC-01 | [I-01](findings/issues/I-01.md) | High | real | owner confirmed | |',
    ));
    expect(realDefectRows(await readRun(dir))).toMatchObject([
      { id: 'DC-01', verdict: 'real', reason: 'owner confirmed', jira: '' },
    ]);
  } finally {
    await cleanup();
  }
});

it('documents the reader report, audit trail, gate checks, and handoff locations', () => {
  for (const section of ['## Summary', '## Environment', '## Steps to reproduce', 'Issue here', '## Actual', '## Expected', 'Audit issue', 'Attempts', 'Gate']) {
    expect(findingTemplate).toContain(section);
  }
  for (const check of ['3 of 3', 'fresh session', 'setup ruled out', 'expected result traced', 'reader report complete', 'Jira description verbatim']) {
    expect(findingTemplate.toLowerCase()).toContain(check.toLowerCase());
  }
  for (const path of ['findings/issues/', 'findings/blockers/', 'findings/excluded/', 'audit/I-NN.md', 'audit/cases/', '## Read this first', '### Blocked by cause']) {
    expect(resultsTemplate).toContain(path);
  }
  for (const rule of ['at least 2 of 3', 'product (intermittent)', 'Run state: paused', 'Gaps', 'Replay those written steps verbatim', 'BUG_<KEY>_<I-NN>', 'validate-run']) {
    expect(executionRules).toContain(rule);
  }
  expect(executionRules).toContain('skills/strategy-test/drafts/inbox.md');
  expect(skill).toContain('skills/strategy-test/drafts/inbox.md');
  expect(skill).toContain('validate-run');
  expect(findingTemplate).toContain('Resume:');
});

it('documents one filing disposition per product issue and settling suspected issues before finishing', () => {
  expect(findingTemplate).not.toMatch(/bullet is optional/i);
  for (const form of [
    '- Filing: not filed: false alarm (<why>)', '- Filing: not filed: by design (<source>)',
    '- Filing: owner decides (<what is missing>)', '- Filing: open (<next step>)',
  ]) expect(findingTemplate).toContain(form);
  expect(findingTemplate).toMatch(/exactly one[^\n]*after `- Audit:`/i);
  expect(findingTemplate).toMatch(/recur[^\n]*existing ticket/i);
  expect(executionRules).toMatch(/before finishing or pausing[^\n]*settle[^\n]*suspected/i);
  expect(executionRules).toMatch(/fresh[- ]session try[^\n]*Defect candidates/i);
  expect(executionRules).toMatch(/owner decides[^\n]*left/i);
  expect(executionRules).toMatch(/validate-run[^\n]*filing-missing[^\n]*filing-open/);
  expect(resultsTemplate).toMatch(/`- Jira:` or `- Filing:`/);
});
