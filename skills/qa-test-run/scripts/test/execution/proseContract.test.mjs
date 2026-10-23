import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';

const skillRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const document = path => readFile(resolve(skillRoot, path), 'utf8');

it('tells an operator how to record each intended action for a deliberately unrun case', async () => {
  const [execution, finding, results] = await Promise.all([
    document('references/execution-rules.md'),
    document('references/finding-template.md'),
    document('references/results-template.md'),
  ]);
  expect(execution).toMatch(/deliberately excluded case[\s\S]*intended case action[\s\S]*Action: not attempted/i);
  expect(finding).toMatch(/excluded[\s\S]*every intended action[\s\S]*not attempted/i);
  expect(finding).toMatch(/Actual:[^\n]*not observed/i);
  expect(finding).toMatch(/attempt count[^\n]*0/i);
  expect(results).toMatch(/not run[^\n]*reason/i);
  expect(results).toMatch(/excluded findings never enter that table/i);
});

it("gives the optional benchmark's real CLI command and usage reference", async () => {
  const skill = await document('SKILL.md');
  expect(skill).toContain('node skills/qa-test-run/scripts/benchmark.mjs --root <qa-plans>');
  expect(skill).toContain('[benchmark usage](scripts/lib/benchmark/README.md)');
  expect(skill).not.toContain('An optional benchmark may receive a one-line pointer');
});
