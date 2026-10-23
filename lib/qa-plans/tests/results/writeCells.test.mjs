import { beforeEach, afterEach, expect, it } from 'vitest';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { seedQaRun } from '../../../../skills/qa-wdio-author/scripts/test/inputs/fixtures/qaRun.mjs';
import { writeRunCells } from '../../results/writeCells.mjs';

let root;
beforeEach(() => { root = mkdtempSync(join(tmpdir(), 'qa-cell-write-')); });
afterEach(() => rmSync(root, { recursive: true, force: true }));

it.each(['Approve', 'Verdict'])('refuses changes to human %s columns', async column => {
  const fixture = seedQaRun(root);
  await expect(writeRunCells({ runDir: fixture.qaRun, selectEdits: run => [{
    row: column === 'Approve' ? run.automationCandidates[0] : run.defectCandidates[0], column, value: 'yes',
  }] })).rejects.toThrow(/only Spec and Jira/);
  expect(readFileSync(fixture.resultsPath, 'utf8')).toBe(fixture.results);
});

it('refuses Jira writeback when the human verdict is not real', async () => {
  const fixture = seedQaRun(root);
  await expect(writeRunCells({ runDir: fixture.qaRun, selectEdits: run => [{
    row: run.defectCandidates[0], column: 'Jira', value: 'BCIN-1234',
  }] })).rejects.toThrow(/human gate is closed/);
  expect(readFileSync(fixture.resultsPath, 'utf8')).toBe(fixture.results);
});
