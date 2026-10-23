import { readFile } from 'node:fs/promises';
import { expect, it } from 'vitest';
import { parseRun, realDefectRows, approvedAutomationRows } from '../../readRun.mjs';

const golden = await readFile(new URL('../fixtures/run-golden/test-results.md', import.meta.url), 'utf8');
const parse = text => parseRun({ text, filePath: '/fixture/test-results.md' });

it.each(['', 'duplicate', 'false-alarm', 'needs-info', 'unreal', 'real pending'])('keeps the Jira gate closed for %s', verdict => {
  expect(realDefectRows({ defectCandidates: [{ verdict }] })).toEqual([]);
});

it('opens only real rows, retaining completed Jira rows in the parsed data', () => {
  const run = parse(golden.replace('| Major | | | |', '| Major | `real` | | BCIN-123 |'));
  expect(realDefectRows(run)).toEqual(run.defectCandidates);
  expect(realDefectRows(run, { actionableOnly: true })).toEqual([]);
  expect(realDefectRows(parse(golden))).toEqual([]);
});

it.each(['yes', 'approved', '[x]', ' YES ', '**Approved**', '`[X]`'])('opens the Author gate for the exact approval %s', approve => {
  const row = { approve, spec: '' };
  expect(approvedAutomationRows({ automationCandidates: [row] })).toEqual([row]);
});

it.each(['', 'no', 'not approved', 'yes please', 'unapproved', '[ ]', 'x', 'true', 'approved later'])('keeps the Author gate closed for %s', approve => {
  expect(approvedAutomationRows({ automationCandidates: [{ approve }] })).toEqual([]);
});

it('separates human approval from completed Spec work', () => {
  const run = parse(golden.replace('| TC-01 | P0 | Browse metadata, add an object, apply and run the report | | |',
    '| TC-01 | P0 | Browse metadata, add an object, apply and run the report | yes | specs/report.spec.js |'));
  expect(approvedAutomationRows(run)).toHaveLength(1);
  expect(approvedAutomationRows(run, { actionableOnly: true })).toEqual([]);
});
