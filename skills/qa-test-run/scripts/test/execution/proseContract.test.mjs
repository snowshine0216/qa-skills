import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';

const skillRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const document = path => readFile(resolve(skillRoot, path), 'utf8');

it('separates never-started records from partial execution without erasing evidence', async () => {
  const [execution, finding, results] = await Promise.all([
    document('references/execution-rules.md'),
    document('references/finding-template.md'),
    document('references/results-template.md'),
  ]);
  const neverStarted = execution.split('\n\n').find(paragraph => paragraph.startsWith('For a never-started case'));
  expect(neverStarted).toContain('Action: not attempted');
  expect(neverStarted).toContain('Actual: not observed');
  expect(neverStarted).toContain('zero attempts');
  expect(neverStarted).toContain('setup blocker');
  const partial = execution.split('\n\n').find(paragraph => paragraph.startsWith('For a partially executed case'));
  expect(partial).toContain('timestamps, observed Actual, screenshots, and actual attempt count');
  expect(partial).toContain('only untouched remaining actions');
  expect(partial).toContain('resume');
  expect(partial).toContain('reproduced at least 2 of 3, retain `fail`');
  expect(partial).toContain('`blocked` only when no reproduced failure was observed');
  expect(finding).toContain('`Action: not attempted` and `Actual: not observed`');
  expect(results).toMatch(/not run[^\n]*reason/i);
  expect(results).toMatch(/excluded findings never enter defect candidates/i);
});

it('rejects bypass-privileged lane accounts before any live effect', async () => {
  const [skill, execution] = await Promise.all([
    document('SKILL.md'), document('references/execution-rules.md'),
  ]);
  for (const text of [skill, execution]) {
    expect(text).toContain('bin/strategy-test-account-gate');
    expect(text).toMatch(/Bypass all object security access checks/);
  }
  const gate = execution.split('\n\n').find(paragraph => paragraph.startsWith('**Account gate.**'));
  expect(gate).toContain('--account QA_LANE_1');
  expect(gate).toContain('exits non-zero');
  expect(gate).toContain('do not start the run');
  expect(gate).toMatch(/never substitute/i);
});

it('pauses a run-wide outage instead of blocking every remaining case', async () => {
  const execution = await document('references/execution-rules.md');
  const outage = execution.split('\n\n').find(paragraph => paragraph.startsWith('**Run-wide outage.**'));
  expect(outage).toContain('Run state: paused: <cause>');
  expect(outage).toContain('one `B-NN` run-level blocker');
  expect(outage).toContain('stay `not run`');
  expect(outage).toContain('same run folder');
});

it('keeps a passed main path a pass when variants are unreached', async () => {
  const execution = await document('references/execution-rules.md');
  expect(execution).toMatch(/\*\*pass\*\*[^\n]*Gaps: <variants>[^\n]*never affect exit criteria/);
  expect(execution).toMatch(/manual, owner-only, or out of scope as `not run`/);
});

it('counts performed product tries separately from the three-try confirmation requirement', async () => {
  const [execution, finding] = await Promise.all([
    document('references/execution-rules.md'), document('references/finding-template.md'),
  ]);
  for (const text of [execution, finding]) {
    expect(text).toContain('Seen N of M');
    expect(text).toContain('M is the actual number of attempts');
    expect(text).toContain('missing tries');
    expect(text).toContain('3 of 3');
  }
  expect(execution).not.toContain('`Seen N of 3`');
});

it('places plans and runs under separate canonical roots in the primary checkout', async () => {
  const text = await document('references/execution-rules.md');
  expect(text).toContain('output/qa-test-plan/<KEY>/test-plan.md');
  expect(text).toContain('output/qa-test-run/<KEY>/runs/<YYYYMMDD-HHMM>/');
  expect(text).toContain('Keep plan and run roots separate');
  expect(text).toContain('Resolve the main worktree before writing');
  expect(text).not.toContain('~/Documents/Repository/qa-plans');
});

it('resolves every run folder to the main checkout through run-dir.mjs, never a clone', async () => {
  const [skill, execution] = await Promise.all([document('SKILL.md'), document('references/execution-rules.md')]);
  expect(skill).toContain('## Canonical run folder');
  expect(skill).toContain('`node skills/qa-test-run/scripts/run-dir.mjs <KEY>`');
  expect(skill).toContain('`node skills/qa-test-run/scripts/run-dir.mjs <KEY> <RUN_ID>`');
  expect(skill).toMatch(/worktree or managed clone is never the home of a run/);
  expect(skill).toMatch(/cannot write to the main checkout, stop and tell the owner/);
  expect(skill).not.toContain('4. Create `output/qa-test-run/');
  expect(execution).toContain('run-dir.mjs');
});

it('illustrates retaining an observed failure while only untouched remaining work is stopped', async () => {
  const [failure, blocker] = await Promise.all([
    document('scripts/test/execution/fixtures/partial-failure.md'),
    document('scripts/test/execution/fixtures/partial-stop.md'),
  ]);
  expect(failure).toContain('Case result: fail');
  expect(failure).toContain('Actual: report title is Error.');
  expect(failure).toContain('evidence/TC-03-step-1.png');
  expect(failure).toContain('2026-10-23T09:35:12+08:00');
  expect(failure).toContain('Actual attempt count: 2');
  expect(failure).toContain('Seen: 2 of 2 actual attempts');
  expect(failure).toContain('missing try 3');
  expect(failure).toContain('2. Action: not attempted');
  expect(blocker).toContain('Case result: blocked');
  expect(blocker).toContain('Actual: report title is Counter.');
});

it('illustrates a two-step partial stop retaining step 1 evidence and one actual attempt', async () => {
  const example = await document('scripts/test/execution/fixtures/partial-stop.md');
  const [performed, untouched] = example.split('2. Action:');
  expect(performed).toContain('1. Action: Open the report.');
  expect(performed).toContain('Actual: report title is Counter.');
  expect(performed).toContain('2026-10-23T09:34:12+08:00');
  expect(performed).toContain('evidence/TC-01-step-1.png');
  expect(performed).not.toContain('not attempted');
  expect(untouched).toContain('not attempted — apply the Region filter.');
  expect(untouched).toContain('Actual: not observed');
  expect(untouched).toContain('Actual attempt count: 1');
  expect(untouched).toContain('resumes TC-01 at step 2');
});

it('illustrates a never-started exclusion with both intended steps and zero attempts', async () => {
  const example = await document('scripts/test/execution/fixtures/never-started.md');
  expect(example).toContain('excluded / not run');
  expect(example.match(/Action: not attempted/g)).toHaveLength(2);
  expect(example.match(/Actual: not observed/g)).toHaveLength(2);
  expect(example).toContain('Seen: 0 of 0');
  expect(example).toContain('Actual attempt count: 0');
  expect(example).not.toContain('.png');
});

it("gives the optional benchmark's real CLI command and usage reference", async () => {
  const skill = await document('SKILL.md');
  expect(skill).toContain('node skills/qa-test-run/scripts/benchmark.mjs --root <qa-plans>');
  expect(skill).toContain('[benchmark usage](scripts/lib/benchmark/README.md)');
  expect(skill).not.toContain('An optional benchmark may receive a one-line pointer');
});

it('routes API-only plans to a harness run instead of browser lanes, and keeps API knowledge in strategy-test topics', async () => {
  const [skill, api] = await Promise.all([document('SKILL.md'), document('references/api-execution.md')]);
  expect(skill).toContain('[API execution](references/api-execution.md)');
  expect(api).toContain('runs/<YYYYMMDD-HHMM>/harness/');
  expect(api).toContain('one lane');
  expect(api).toMatch(/fresh session[^\n]*log out[^\n]*log in/i);
  expect(api).toContain('evidence/<TC-NN>/stepNN.json');
  expect(api).toMatch(/independent oracle/i);
  expect(api).toContain('skills/strategy-test/domain-skills/');
  expect(api).toContain('drafts/inbox.md');
  expect(api).toMatch(/never call a bulk delete/i);
});

it('keeps an unexplained server error during setup open as a suspected product finding', async () => {
  const execution = await document('references/execution-rules.md');
  const setup = execution.split('\n\n').find(paragraph => paragraph.startsWith('**Setup errors.**'));
  expect(setup).toBeDefined();
  expect(setup).toContain('iServerCode');
  expect(setup).toContain('product (suspected)');
  expect(setup).toMatch(/reopening the saved copy[^.]*never closes/i);
  expect(setup).toMatch(/one replay/i);
  expect(setup).toContain('BCFR-6858');
});
