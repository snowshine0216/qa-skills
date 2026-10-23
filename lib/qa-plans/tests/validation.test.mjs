import { expect, it } from 'vitest';
import { parsePlan } from '../parsePlan.mjs';

const filePath = '/feature/test-plan.md';
const caseLine = '- TC-01 [P0] Run report (Library / authoring; automate: yes)';
const planText = `Status: approved\n\n## Test objects\n| Object | Kind | Status | Where / how to create | Used by |\n| --- | --- | --- | --- | --- |\n\n## Cases\n\n### E2E\n#### Journey\n${caseLine}\n`;

it('rejects duplicate global case IDs rather than making downstream selection ambiguous', () => {
  const text = `${planText}\n### Functional\n#### Repeated\n${caseLine}\n`;
  expect(() => parsePlan({ text, filePath })).toThrow('duplicate case ID: TC-01');
});

it('rejects conflicting Status lines instead of choosing one', () => {
  const text = `Status: skeleton\n${planText}`;
  expect(() => parsePlan({ text, filePath })).toThrow('exactly one Status');
});

it('reports malformed linked case metadata against its source file', () => {
  const text = 'Status: approved\n\n## Cases\n### E2E\n[cases](cases/e2e.md)\n';
  const caseFiles = { 'cases/e2e.md': '#### Journey\n##### TC-01 broken metadata\n' };
  expect(() => parsePlan({ text, filePath, caseFiles })).toThrow('/feature/cases/e2e.md: malformed case');
});

it('retains multiline prerequisites, steps, and expected results from Windows-edited plans', () => {
  const block = `${caseLine.replace('- ', '##### ')}\nPre: signed in.\n  Open the report.\n1. Run the report.\n   Wait for the grid.\n   → Results load.\n     The row count is 20.\n   → No error appears.\n`;
  const text = planText.replace(caseLine, block).replaceAll('\n', '\r\n');
  expect(parsePlan({ text, filePath }).cases[0]).toMatchObject({
    pre: 'signed in.\nOpen the report.',
    steps: [{ number: 1, text: 'Run the report.\nWait for the grid.', expected: ['Results load.\nThe row count is 20.', 'No error appears.'] }],
  });
});

it.each([
  '<!--\nStatus: approved\n-->\n',
  '```markdown\nStatus: approved\n```\n',
])('never opens a plan whose only approval is hidden in Markdown', hidden => {
  const text = planText.replace('Status: approved\n', hidden);
  expect(() => parsePlan({ text, filePath })).toThrow('missing Status');
});

it('ignores example headings/cases inside fences while retaining the raw case block', () => {
  const example = '\n```markdown\n### Wrong category\n##### TC-99 [P0] Example (Library / authoring; automate: yes)\n```\n';
  const plan = parsePlan({ text: planText + example, filePath });
  expect(plan.categories.map(item => item.name)).toEqual(['E2E']);
  expect(plan.cases.map(item => item.id)).toEqual(['TC-01']);
  expect(plan.cases[0].rawBlock).toContain('##### TC-99');
});

it.each(['* TC-01 missing metadata', '+ TC-broken [P0] invalid ID'])('rejects malformed case-looking content: %s', line => {
  const text = planText.replace(caseLine, line);
  expect(() => parsePlan({ text, filePath })).toThrow(`${filePath}: malformed case`);
});
