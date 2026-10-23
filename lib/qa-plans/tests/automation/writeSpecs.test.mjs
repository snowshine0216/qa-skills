import { beforeEach, afterEach, expect, it } from 'vitest';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { seedQaRun } from '../../../../skills/qa-wdio-author/scripts/test/inputs/fixtures/qaRun.mjs';
import { writeAutomationSpecs } from '../../automation/writeSpecs.mjs';

let root;
beforeEach(() => { root = mkdtempSync(join(tmpdir(), 'qa-spec-write-')); });
afterEach(() => rmSync(root, { recursive: true, force: true }));
const spec = 'tests/wdio/specs/regression/objectBrowser/browse.spec.js';

it('updates only Spec bytes, preserving escaped pipes, CRLF and human verdicts', async () => {
  const fixture = seedQaRun(root);
  const before = fixture.results.replace('| Browse metadata,', '| Browse \\| metadata,').replace(/\n/g, '\r\n');
  writeFileSync(fixture.resultsPath, before);
  await writeAutomationSpecs({ runDir: fixture.qaRun, feature: fixture.feature,
    updates: [{ case: 'TC-01', spec }] });
  expect(readFileSync(fixture.resultsPath, 'utf8')).toBe(before.replace('| yes | |', `| yes | ${spec} |`));
  expect(readFileSync(fixture.planPath, 'utf8')).toBe(fixture.plan);
});

it('rechecks current approval and leaves the whole file untouched on revocation', async () => {
  const fixture = seedQaRun(root);
  const before = fixture.results.replace('| yes | |', '| [ ] | |');
  writeFileSync(fixture.resultsPath, before);
  await expect(writeAutomationSpecs({ runDir: fixture.qaRun, feature: fixture.feature,
    updates: [{ case: 'TC-01', spec }] })).rejects.toThrow(/approv/);
  expect(readFileSync(fixture.resultsPath, 'utf8')).toBe(before);
});

it('refuses ambiguous cases before writing any cell', async () => {
  const fixture = seedQaRun(root);
  const row = fixture.results.split('\n').find(line => line.includes('| yes | |'));
  const before = fixture.results.replace(row, `${row}\n${row}`);
  writeFileSync(fixture.resultsPath, before);
  await expect(writeAutomationSpecs({ runDir: fixture.qaRun, feature: fixture.feature,
    updates: [{ case: 'TC-01', spec }] })).rejects.toThrow(/ambiguous/);
  expect(readFileSync(fixture.resultsPath, 'utf8')).toBe(before);
});

it('does not overwrite a completed row, including on retry', async () => {
  const fixture = seedQaRun(root);
  const options = { runDir: fixture.qaRun, feature: fixture.feature, updates: [{ case: 'TC-01', spec }] };
  await writeAutomationSpecs(options);
  const before = readFileSync(fixture.resultsPath, 'utf8');
  await writeAutomationSpecs(options);
  expect(readFileSync(fixture.resultsPath, 'utf8')).toBe(before);
  await expect(writeAutomationSpecs({ ...options, updates: [{ case: 'TC-01', spec: 'another.spec.js' }] }))
    .rejects.toThrow(/already/);
  expect(readFileSync(fixture.resultsPath, 'utf8')).toBe(before);
});

it('refuses a pass result revoked in the current write snapshot', async () => {
  const fixture = seedQaRun(root);
  const current = fixture.results.replace('| TC-01 | P0 | E2E / Object selection journey | pass |',
    '| TC-01 | P0 | E2E / Object selection journey | blocked |');
  let written = false;
  await expect(writeAutomationSpecs({ runDir: fixture.qaRun, feature: fixture.feature,
    updates: [{ case: 'TC-01', spec }] }, {
    readFile: async () => current,
    writeFileAtomic: async () => { written = true; },
  })).rejects.toThrow(/pass result/);
  expect(written).toBe(false);
});

it('refuses changed source text before atomic publication', async () => {
  const fixture = seedQaRun(root);
  let reads = 0;
  let written = false;
  await expect(writeAutomationSpecs({ runDir: fixture.qaRun, feature: fixture.feature,
    updates: [{ case: 'TC-01', spec }] }, {
    readFile: async () => ++reads === 1 ? fixture.results : fixture.results.replace('| yes | |', '| [ ] | |'),
    writeFileAtomic: async () => { written = true; },
  })).rejects.toThrow(/changed before writeback/);
  expect(written).toBe(false);
});

it('preserves other rows when two approved cases receive different specs', async () => {
  const fixture = seedQaRun(root);
  const before = fixture.results.replace("| Parent sort comes back after opening an attribute's children | | |",
    "| Parent sort comes back after opening an attribute's children | **Approved** | |");
  writeFileSync(fixture.resultsPath, before);
  await writeAutomationSpecs({ runDir: fixture.qaRun, feature: fixture.feature,
    updates: [{ case: 'TC-01', spec }, { case: 'TC-03', spec: 'tests/wdio/sort.spec.js' }] });
  expect(readFileSync(fixture.resultsPath, 'utf8')).toBe(before
    .replace('| yes | |', `| yes | ${spec} |`)
    .replace('| **Approved** | |', '| **Approved** | tests/wdio/sort.spec.js |'));
});

it('does not schedule or validate newly approved unrelated rows during an existing writeback', async () => {
  const fixture = seedQaRun(root);
  const before = fixture.results.replace('| Prompt shows its detailed subtype | | |',
    '| Prompt shows its detailed subtype | yes | |');
  writeFileSync(fixture.resultsPath, before);
  await writeAutomationSpecs({ runDir: fixture.qaRun, feature: fixture.feature,
    updates: [{ case: 'TC-01', spec }] });
  expect(readFileSync(fixture.resultsPath, 'utf8')).toBe(before.replace('| yes | |', `| yes | ${spec} |`));
});

it('supports borderless source tables and a file without a final newline', async () => {
  const fixture = seedQaRun(root);
  const [prefix, table] = fixture.results.split('## Automation candidates');
  const before = prefix + '## Automation candidates' + table.replace(/^\|.*\|$/gm,
    line => line.slice(1, -1)).trimEnd();
  writeFileSync(fixture.resultsPath, before);
  await writeAutomationSpecs({ runDir: fixture.qaRun, feature: fixture.feature,
    updates: [{ case: 'TC-01', spec }] });
  expect(readFileSync(fixture.resultsPath, 'utf8')).toBe(before.replace(' yes | ', ` yes |${spec}  `));
});
