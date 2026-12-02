import { rm, symlink } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, expect, it } from 'vitest';
import { validateRunDir } from '../../results/validateRunDir.mjs';
import { lintIssueReport, validateRunDir as reexported } from '../../readRun.mjs';
import { runDirFixture, validRunFiles } from './runDirFixture.mjs';

const cleanups = [];
afterEach(async () => { await Promise.all(cleanups.splice(0).map(cleanup => cleanup())); });

async function validate(edit = files => files) {
  const fixture = await runDirFixture(edit(validRunFiles()));
  cleanups.push(fixture.cleanup);
  return { dir: fixture.dir, result: await validateRunDir(fixture.dir) };
}
const editText = (name, before, after) => files => ({ ...files, [name]: files[name].replace(before, after) });
const editResults = (before, after) => editText('test-results.md', before, after);
const pipe = (...edits) => files => edits.reduce((current, edit) => edit(current), files);
const rules = result => result.problems.map(({ file, problem }) => `${file} ${problem.split(':')[0]}`);

it('accepts a readable run folder', async () => {
  const { dir, result } = await validate();
  expect(result).toEqual({ ok: true, filePath: join(dir, 'test-results.md'), problems: [] });
});

const FILING_LINE = '- Filing: owner decides (verdict on DC-1, then Jira)\n';

it('flags a product issue with no filing decision in a finished run', async () => {
  const { result } = await validate(editText('findings/issues/I-01.md', FILING_LINE, ''));
  expect(rules(result)).toEqual(['findings/issues/I-01.md filing-missing']);
});

it('flags a Filing open bullet in a paused run', async () => {
  const { result } = await validate(pipe(
    editText('findings/issues/I-01.md', FILING_LINE, '- Filing: open (retry in a fresh session)\n'),
    editResults(/^Run state: .*$/m, 'Run state: paused: environment down'),
  ));
  expect(rules(result)).toEqual(['findings/issues/I-01.md filing-open']);
});

it('accepts a Filing open bullet while the run is running', async () => {
  const { result } = await validate(pipe(
    editText('findings/issues/I-01.md', FILING_LINE, '- Filing: open (retry in a fresh session)\n'),
    editResults(/^Run state: .*$/m, 'Run state: running (TC-05)'),
  ));
  expect(result.problems).toEqual([]);
});

it('is re-exported with the issue linter from readRun', () => {
  expect(reexported).toBe(validateRunDir);
  expect(typeof lintIssueReport).toBe('function');
});

it.each([
  ['the section', '## Read this first\n', '## Other\n'],
  ['Issues found', '### Issues found\n', '### Other\n'],
  ['Blocked by cause', '### Blocked by cause\n', '### Elsewhere\n'],
])('flags a Read this first index missing %s', async (_, before, after) => {
  const { result } = await validate(editResults(before, after));
  expect(result.ok).toBe(false);
  expect(rules(result)).toContain('test-results.md read-this-first');
});

it('flags a Read this first index placed after Summary', async () => {
  const { result } = await validate(files => {
    const text = files['test-results.md'];
    const index = /## Read this first\n[\s\S]*?(?=## Summary)/.exec(text)[0];
    return { ...files, 'test-results.md': text.replace(index, '').replace('## Notes for next time', `${index}## Notes for next time`) };
  });
  expect(rules(result)).toContain('test-results.md read-this-first');
});

it.each([
  ['no link', '[I-01 Shortcut filter error](findings/issues/I-01.md) |\n| TC-04', 'Shortcut filter error |\n| TC-04'],
  ['a missing report', '| **fail** | [I-01 Shortcut filter error](findings/issues/I-01.md)', '| **fail** | [I-09](findings/issues/I-09.md)'],
])('flags a fail row with %s', async (_, before, after) => {
  expect(rules((await validate(editResults(before, after))).result)).toContain('test-results.md fail-link');
});

it('reports issue lint problems against the issue file', async () => {
  const { result } = await validate(editText('findings/issues/I-01.md', 'Switch to Design mode.', 'Open L1-P22 in Design mode.'));
  expect(result.problems).toEqual([{ file: 'findings/issues/I-01.md', problem: expect.stringMatching(/^alias: "L1-P22"/) }]);
});

const suspected = (seen, files) => pipe(
  editText('findings/issues/I-01.md', '- Kind: product (confirmed)\n- Severity (proposed): High\n- Seen: 3 of 3', `- Kind: product (suspected)\n- Severity (proposed): High\n- Seen: ${seen}`),
  editResults('| product (confirmed) | TC-131 |', '| product (suspected) | TC-131 |'),
  editResults(/\| DC-1 .*\n/, ''),
)(files);

it('accepts a suspected issue seen twice as a fail', async () => {
  expect((await validate(files => suspected('2 of 3', files))).result.problems).toEqual([]);
});

it.each([
  ['a suspected issue seen once', files => suspected('1 of 3', files)],
  ['a tool issue', pipe(
    editText('findings/issues/I-01.md', 'product (confirmed)', 'tool'),
    editResults('| product (confirmed) | TC-131 |', '| tool | TC-131 |'), editResults(/\| DC-1 .*\n/, ''))],
])('flags a fail row backed by %s', async (_, edit) => {
  expect(rules((await validate(edit)).result)).toEqual(['test-results.md fail-repro']);
});

it('flags a failing issue missing from Issues found', async () => {
  const { result } = await validate(editResults(/- \[I-01\].*\n/, ''));
  expect(rules(result)).toEqual(['test-results.md issues-found']);
});

it.each([
  ['no link', '[B-01 no healthy upstream](findings/blockers/B-01.md) |\n| TC-05', 'no healthy upstream |\n| TC-05'],
  ['a missing blocker', '| blocked | [B-01 no healthy upstream](findings/blockers/B-01.md)', '| blocked | [B-07](findings/blockers/B-07.md)'],
])('flags a blocked row with %s', async (_, before, after) => {
  expect(rules((await validate(editResults(before, after))).result)).toContain('test-results.md blocked-link');
});

it('flags a blocker missing from Blocked by cause', async () => {
  const { result } = await validate(editResults(/\| \[B-01\].*\n/, ''));
  expect(rules(result)).toEqual(['test-results.md blocked-by-cause']);
});

it('flags a not run row without a reason', async () => {
  const { result } = await validate(editResults('| not run | Needs Developer on a Windows VM |', '| not run | |'));
  expect(rules(result)).toEqual(['test-results.md not-run-reason']);
});

it('flags a Findings kind that differs from the report kind', async () => {
  const { result } = await validate(editResults('| product (confirmed) | TC-131 |', '| product (suspected) | TC-131 |'));
  expect(rules(result)).toEqual(['test-results.md kind-mismatch']);
});

it.each([
  ['title', '# B-01: Environment', '# Blocker: Environment'],
  ['Cases', '- Cases: TC-04, TC-05\n', ''],
  ['Unblock', '- Unblock: Restore Library, then resume this run\n', ''],
])('flags a blocker file missing its %s', async (_, before, after) => {
  const { result } = await validate(editText('findings/blockers/B-01.md', before, after));
  expect(rules(result)).toEqual(['findings/blockers/B-01.md blocker-format']);
});

it('flags a defect candidate that is not a confirmed issue', async () => {
  const { result } = await validate(editResults('| DC-1 | [I-01 Shortcut filter error](findings/issues/I-01.md) |', '| DC-1 | I-01 |'));
  expect(rules(result)).toEqual(['test-results.md defect-candidate']);
});

it('flags a broken finding link outside the result rows', async () => {
  const { result } = await validate(editResults('| [B-01 no healthy upstream](findings/blockers/B-01.md) | blocker |', '| [B-02](findings/blockers/B-02.md) | blocker |'));
  expect(rules(result)).toEqual(['test-results.md broken-link']);
});

it('flags finding links that leave the run folder', async () => {
  const { result } = await validate(editResults('- [I-01](findings/issues/I-01.md)', '- [I-01](findings/issues/I-01.md) [old](../other/findings/issues/I-01.md)'));
  expect(rules(result)).toEqual(['test-results.md link-outside']);
});

it('flags finding symlinks that resolve outside the run folder', async () => {
  const outside = await runDirFixture({ 'I-01.md': validRunFiles()['findings/issues/I-01.md'] });
  cleanups.push(outside.cleanup);
  const { dir } = await validate(files => ({ ...files, 'findings/issues/I-01.md': undefined, 'findings/issues/keep.md': '' }));
  await symlink(join(outside.dir, 'I-01.md'), join(dir, 'findings/issues/I-01.md'));
  expect(rules(await validateRunDir(dir))).toContain('test-results.md link-outside');
});

it('passes through an unreadable test-results.md', async () => {
  const { dir } = await validate();
  await rm(join(dir, 'test-results.md'));
  await expect(validateRunDir(dir)).rejects.toMatchObject({ filePath: join(dir, 'test-results.md'), problem: expect.stringContaining('cannot read file') });
});

it('reports problems for an older run without throwing', async () => {
  const golden = fileURLToPath(new URL('../fixtures/run-golden', import.meta.url));
  const result = await validateRunDir(golden);
  expect(result.ok).toBe(false);
  expect(rules(result)).toContain('test-results.md read-this-first');
});

it('ignores web links in finding cells', async () => {
  const { result } = await validate(editResults('| Needs Developer on a Windows VM |', '| Needs Developer, see [ticket](https://jira/BCIN-1) |'));
  expect(result.problems).toEqual([]);
});

it('accepts a P3 case in Results and in the Summary, as plans allow P3', async () => {
  const { result } = await validate(pipe(
    editResults('| TC-05 | P1 |', '| TC-05 | P3 |'),
    editResults(/^\| P1 \| 1 \| 1 \| 1 \| 1 \| 4 \|$/m, '| P1 | 1 | 1 | 1 | 0 | 3 |\n| P3 | 0 | 0 | 0 | 1 | 1 |'),
  ));
  expect(result.problems).toEqual([]);
});

it('still rejects a priority outside P0 to P3', async () => {
  const fixture = await runDirFixture(editResults('| TC-05 | P1 |', '| TC-05 | P4 |')(validRunFiles()));
  cleanups.push(fixture.cleanup);
  await expect(validateRunDir(fixture.dir)).rejects.toMatchObject({ problem: expect.stringMatching(/^unknown priority .*: P4$/) });
});
