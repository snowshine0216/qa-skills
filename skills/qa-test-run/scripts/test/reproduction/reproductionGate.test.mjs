import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { approvedAutomationRows, readRun, realDefectRows } from '../../../../../lib/qa-plans/readRun.mjs';

const fixture = await readFile(new URL('./fixtures/run.md', import.meta.url), 'utf8');
const findingTemplate = await readFile(new URL('../../../references/finding-template.md', import.meta.url), 'utf8');
const resultsTemplate = await readFile(new URL('../../../references/results-template.md', import.meta.url), 'utf8');
const executionRules = await readFile(new URL('../../../references/execution-rules.md', import.meta.url), 'utf8');
const skill = await readFile(new URL('../../../SKILL.md', import.meta.url), 'utf8');

async function readFixture(text = fixture) {
  const dir = await mkdtemp(join(tmpdir(), 'qa-test-run-reproduction-'));
  await writeFile(join(dir, 'test-results.md'), text);
  return { dir, run: await readRun(dir), cleanup: () => rm(dir, { recursive: true, force: true }) };
}

it('keeps suspected and excluded findings out of the defect candidate gate', async () => {
  const { run, cleanup } = await readFixture();
  try {
    expect(run.findings.map(row => row.kind)).toEqual([
      'product (suspected)', 'product (suspected)', 'tool', 'blocker', 'excluded',
    ]);
    expect(run.defectCandidates).toHaveLength(1);
    expect(realDefectRows(run)).toEqual([]);
    expect(run.automationCandidates.map(row => [row.case, row.priority, row.approve, row.spec])).toEqual([
      ['TC-06', 'P0', '', ''], ['TC-08', 'P0', '', ''], ['TC-07', 'P1', '', ''],
    ]);
    expect(approvedAutomationRows(run)).toEqual([]);
  } finally {
    await cleanup();
  }
});

it('opens Jira handoff only after a human marks a confirmed candidate real', async () => {
  const { dir, run, cleanup } = await readFixture();
  try {
    expect(run.defectCandidates[0]).toMatchObject({ verdict: '', reason: '', jira: '' });
    expect(realDefectRows(run)).toEqual([]);

    await writeFile(join(dir, 'test-results.md'), fixture.replace(
      '| DC-01 | findings/issues/I-03.md | Major | | | |',
      '| DC-01 | findings/issues/I-03.md | Major | real | owner confirmed | |',
    ));
    expect(realDefectRows(await readRun(dir))).toMatchObject([
      { id: 'DC-01', verdict: 'real', reason: 'owner confirmed', jira: '' },
    ]);
  } finally {
    await cleanup();
  }
});

it('documents the complete reproduction checklist and deterministic handoff locations', async () => {
  for (const section of ['## Where', '## Before you start', '## Steps', '## Attempts', '## Reproduction gate checklist', '## Limits', '## Next action']) {
    expect(findingTemplate).toContain(section);
  }
  for (const check of ['3 of 3 tries', 'fresh session', 'setup ruled out', 'expected result traced', 'Jira-ready record']) {
    expect(findingTemplate.toLowerCase()).toContain(check.toLowerCase());
  }
  for (const path of ['findings/issues/', 'findings/blockers/', 'findings/excluded/']) {
    expect(resultsTemplate).toContain(path);
  }
  expect(executionRules).toContain('skills/strategy-test/drafts/inbox.md');
  expect(skill).toContain('skills/strategy-test/drafts/inbox.md');
  expect(executionRules).toContain('step reached');
  expect(executionRules).toContain('resume');

  const examples = await Promise.all([
    'findings/issues/I-01-one-of-three.md',
    'findings/issues/I-02-missing-setup.md',
    'findings/issues/I-03-confirmed-unjudged.md',
    'findings/issues/T-01-recovered-tool.md',
    'findings/blockers/B-01-setup.md',
    'findings/excluded/X-01-manual.md',
  ].map(path => readFile(new URL(`./fixtures/${path}`, import.meta.url), 'utf8')));
  expect(examples[0]).toContain('Seen: 1 of 3 attempts');
  expect(examples[0]).toContain('attempts 2 and 3 missing');
  expect(examples[1]).toContain('Setup ruled out: no');
  expect(examples[1]).toContain('Gate result: product (suspected)');
  expect(examples[2]).toContain('Gate result: product (confirmed)');
  expect(examples[2]).toContain('awaiting human verdict');
  expect(examples[3]).toContain('Kind/state: tool / recovered');
  expect(examples[4]).toContain('Kind/state: blocker / blocked');
  expect(examples[5]).toContain('Kind/state: excluded / not run');
});
