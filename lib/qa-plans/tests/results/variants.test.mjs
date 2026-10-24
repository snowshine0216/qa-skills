import { readFile } from 'node:fs/promises';
import { expect, it } from 'vitest';
import { parseRun } from '../../parseRun.mjs';

const filePath = '/variant/test-results.md';
const golden = await readFile(new URL('../fixtures/run-golden/test-results.md', import.meta.url), 'utf8');
const parse = text => parseRun({ text, filePath });

it.each([
  ['running (TC-06)', { status: 'running', currentCase: 'TC-06' }],
  ['paused: waiting for limited user', { status: 'paused', reason: 'waiting for limited user' }],
  ['finished', { status: 'finished', detail: '' }],
])('reads partial run state %s without requiring finished results', (state, expected) => {
  const text = golden.replace('**finished** 15:12', state).replace('| **fail** |', '| `running` |');
  expect(parse(text).runState).toMatchObject(expected);
  expect(parse(text).results[5].result).toBe('running');
});

it('accepts formatted headers, borderless tables, escaped pipes and optional Findings verdicts', () => {
  const text = golden.replace('Plan:', '**Plan:**').replace('Run:', '**Run:**')
    .replace(' · Tester:', ' · Model: `sol` · Tester:')
    .replaceAll('Python query report shows Type "Report"]', 'Python query \\| report shows Type "Report"]')
    .replace('| Next action |', '| Next action | Verdict |')
    .replace('## Findings\n\n| Finding | Kind | Cases | State | Next action | Verdict |\n| --- | --- | --- | --- | --- |',
      '## Findings\n\n| Finding | Kind | Cases | State | Next action | Verdict |\n| --- | --- | --- | --- | --- | --- |')
    .replace(/(\| (?:tool|product \(confirmed\)|product \(suspected\)|setup|manual) \|[^\n]+) \|/g, '$1 | `needs-info` |')
    .replace(/^\| (.*) \|$/gm, '$1');
  const run = parse(text);
  expect(run.header.model).toBe('sol');
  expect(run.findings[2].verdict).toBe('needs-info');
  expect(run.defectCandidates[0].finding).toContain('query | report');
});

it.each(['Summary', 'Results', 'Findings', 'Test objects', 'Defect candidates', 'Automation candidates', 'Notes for next time'])
  ('reports the filename when required section %s is missing', name => {
    expect(() => parse(golden.replace(`## ${name}\n`, `## Other\n`))).toThrow(filePath);
    expect(() => parse(golden.replace(`## ${name}\n`, `## Other\n`))).toThrow(`missing ${name}`);
  });

it('distinguishes valid empty tables from missing and malformed tables', () => {
  const empty = golden.replace(/^\| (?:DC-1|TC-\d+|\[I-|\[TC-|`(?:RPT|FLD)_).*\n/gm, '');
  const run = parse(empty);
  for (const key of ['results', 'findings', 'testObjects', 'defectCandidates', 'automationCandidates']) expect(run[key]).toEqual([]);
  expect(() => parse(golden.replace('| Major | | | |', '| Major | | |'))).toThrow('malformed Defect candidates row');
  expect(() => parse(golden.replace('| ID | Finding | Severity | Verdict | Reason | Jira |', '| ID | Finding | Wrong | Verdict | Reason | Jira |'))).toThrow('missing Defect candidates table');
  expect(() => parse(golden.replace('| --- | --- | --- | --- | --- | --- |', '| -- | --- | --- | --- | --- | --- |'))).toThrow('malformed Summary table');
});

it.each([
  ['| **fail** |', '| unknown |', 'Result'], ['| P0 | E2E', '| P9 | E2E', 'priority'],
  ['| Major | | | |', '| Major | unreal | | |', 'Verdict'],
  ['| Major | | | |', '| Major | false-alarm | environment/not-a-code | |', 'Reason'],
  ['| product (suspected) |', '| network |', 'Kind'],
  ['Run state: **finished** 15:12', 'Run state: done', 'Run state'],
  ['| P0 | 1 |', '| P0 | nope |', 'Summary'],
  [' · Build: 26.08.0012', '', 'Build'],
  ['Status at run: approved', 'Status at run: ready', 'Status at run'],
])('rejects invalid public values: %s', (before, after, problem) => {
  expect(() => parse(golden.replace(before, after))).toThrow(filePath);
  expect(() => parse(golden.replace(before, after))).toThrow(problem);
});

it.each(['', 'real', 'duplicate', 'false-alarm', 'needs-info'])('distinguishes candidate verdict %s', verdict => {
  expect(parse(golden.replace('| Major | | | |', `| Major | ${verdict} | | |`)).defectCandidates[0].verdict).toBe(verdict);
});

it('keeps duplicate Jira keys as free-text reasons', () => {
  const row = parse(golden.replace('| Major | | | |', '| Major | duplicate | BCIN-123 | |')).defectCandidates[0];
  expect(row).toMatchObject({ verdict: 'duplicate', reason: 'BCIN-123', reasonCategory: null });
});

it.each(['real', 'needs-info'])('keeps %s explanations as free text', verdict => {
  const row = parse(golden.replace('| Major | | | |', `| Major | ${verdict} | env: follow-up details | |`)).defectCandidates[0];
  expect(row).toMatchObject({ verdict, reason: 'env: follow-up details', reasonCategory: null });
});

it.each(['env', 'test-object', 'plan', 'tool', 'by-design'])('classifies false-alarm reason %s with a note', reason => {
  const text = golden.replace('| Major | | | |', `| Major | false-alarm | ${reason}: setup was checked | |`);
  const row = parse(text).defectCandidates[0];
  expect(row).toMatchObject({ verdict: 'false-alarm', reason: `${reason}: setup was checked`, reasonCategory: reason });
  expect(row.rawCells[4]).toBe(`${reason}: setup was checked`);
  expect(row.source.line).toBe(golden.split('\n').findIndex(line => line.startsWith('| DC-1 |')) + 1);
});

it.each(['env', 'test-object', 'plan', 'tool', 'by-design'])('preserves bare false-alarm reason %s', reason => {
  const row = parse(golden.replace('| Major | | | |', `| Major | false-alarm | ${reason} | |`)).defectCandidates[0];
  expect(row).toMatchObject({ reason, reasonCategory: reason });
});

it.each([
  ['env', 'env — setup was checked'],
  ['test-object', 'test-object - bad fixture'],
  ['plan', 'plan wrong expectation'],
  ['tool', 'tool: timeout'],
  ['by-design', 'by-design — intended behavior'],
])('accepts false-alarm category with supported boundary %s', (reasonCategory, reason) => {
  const row = parse(golden.replace('| Major | | | |', `| Major | false-alarm | ${reason} | |`)).defectCandidates[0];
  expect(row).toMatchObject({ reason, reasonCategory });
});

it('keeps blank and non-false-alarm categories unclassified', () => {
  const blank = parse(golden).defectCandidates[0];
  const duplicate = parse(golden.replace('| Major | | | |', '| Major | duplicate | BCIN-123 | |')).defectCandidates[0];
  expect(blank).toMatchObject({ reason: '', reasonCategory: null });
  expect(duplicate.reasonCategory).toBeNull();
});

it('reads a formatted optional Findings Verdict column before State', () => {
  const text = golden.replace('| Finding | Kind | Cases | State | Next action |', '| Finding | Kind | Cases | **Verdict** | State | Next action |')
    .replace('## Findings\n\n| Finding | Kind | Cases | **Verdict** | State | Next action |\n| --- | --- | --- | --- | --- |',
      '## Findings\n\n| Finding | Kind | Cases | **Verdict** | State | Next action |\n| --- | --- | --- | --- | --- | --- |')
    .replace(/(\| (?:tool|product \(confirmed\)|product \(suspected\)|setup|manual) \| TC-\d+) \|/g, '$1 | false-alarm |');
  expect(parse(text).findings[0]).toMatchObject({ verdict: 'false-alarm', state: 'recovered', nextAction: 'none; watch for repeats' });
});

it('accepts formatting around numeric Summary values and the Run state label', () => {
  const run = parse(golden.replace('| P0 | 1 |', '| P0 | **1** |').replace('Run state:', '**Run state:**'));
  expect(run.summary[0].pass).toBe(1);
  expect(run.runState.status).toBe('finished');
});

it.each(['Summary', 'Results', 'Findings', 'Test objects', 'Defect candidates', 'Automation candidates'])
  ('does not silently replace a missing %s table with an empty array', name => {
    const changed = golden.replace(new RegExp(`(## ${name}\\n)[\\s\\S]*?(?=\\n## |$)`), '$1\nNo rows yet.\n');
    expect(() => parse(changed)).toThrow(`missing ${name} table`);
  });

it('rejects duplicate required sections instead of dropping rows', () => {
  expect(() => parse(`${golden}\n## Results\n`)).toThrow('duplicate Results section');
});

it.each(['product (confirmed)', 'product (suspected)', 'tool', 'automation', 'blocker', 'excluded', 'setup', 'manual'])
  ('reads the finding kind %s', kind => {
    expect(parse(golden.replace('| tool | TC-04 |', `| ${kind} | TC-04 |`)).findings[0].kind).toBe(kind);
  });

it.each(['existing', 'to-create', 'to-create (unverified)', 'prerequisite'])('reads the object plan status %s', status => {
  expect(parse(golden.replace('| existing | reused | opened | yes |', `| ${status} | reused | opened | yes |`)).testObjects[0].planStatus).toBe(status);
});

it('ignores fenced and commented examples rather than treating them as candidate rows', () => {
  const text = golden.replace('## Defect candidates\n',
    '## Defect candidates\n\n```markdown\n| ID | Finding | Severity | Verdict | Reason | Jira |\n| --- | --- | --- | --- | --- | --- |\n| FAKE | example | Major | real | | |\n```\n<!-- | hidden | example | Major | real | | | -->\n');
  expect(parse(text).defectCandidates.map(row => row.id)).toEqual(['DC-1']);
});

it('reads the intermittent product finding kind', () => {
  expect(parse(golden.replace('| tool | TC-04 |', '| product (intermittent) | TC-04 |')).findings[0].kind).toBe('product (intermittent)');
});

it('reads runs with or without the Read this first index', () => {
  const indexed = golden.replace('## Summary\n', '## Read this first\n\n1 fail of 13.\n\n### Issues found\n\n### Blocked by cause\n\n## Summary\n');
  expect(parse(indexed).results).toHaveLength(13);
  expect(parse(golden).results).toHaveLength(13);
});
