import { afterEach, beforeEach, expect, it } from 'vitest';
import { mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { seedQaRun } from '../../../../skills/qa-wdio-author/scripts/test/inputs/fixtures/qaRun.mjs';
import { readAutomationInput } from '../../automation/input.mjs';

let root;
beforeEach(() => { root = mkdtempSync(join(tmpdir(), 'qa-automation-input-')); });
afterEach(() => rmSync(root, { recursive: true, force: true }));

function seedPlatformRun(folder) {
  const seeded = seedQaRun(root);
  const featureDir = join(root, folder);
  renameSync(seeded.featureDir, featureDir);
  return { featureDir, qaRun: join(featureDir, 'runs', 'run-1'), planPath: join(featureDir, 'test-plan.md') };
}

it('reads a base-key feature folder unchanged', async () => {
  const { qaRun } = seedQaRun(root);
  const input = await readAutomationInput({ runDir: qaRun, feature: 'BCIN-8171' });
  expect(input.selected.map(item => item.case.id)).toEqual(['TC-01']);
});

it('reads a per-platform folder whose plan Jira is the base key', async () => {
  const { qaRun } = seedPlatformRun('BCIN-8171-web');
  const input = await readAutomationInput({ runDir: qaRun, feature: 'BCIN-8171-web' });
  expect(input.plan.header.jira).toBe('BCIN-8171');
  expect(input.selected.map(item => item.case.id)).toEqual(['TC-01']);
});

it.each(['BCIN-8171', 'BCIN-8171-ios', 'BCIN-8171-Web', '../BCIN-8171-web'])
('rejects feature %s that does not name the per-platform folder', async feature => {
  const { qaRun } = seedPlatformRun('BCIN-8171-web');
  await expect(readAutomationInput({ runDir: qaRun, feature })).rejects.toThrow(/feature/);
});

it.each(['OTHER-1', 'BCIN-8171-web'])('rejects plan Jira %s under a per-platform folder', async jira => {
  const { qaRun, planPath } = seedPlatformRun('BCIN-8171-web');
  writeFileSync(planPath, readFileSync(planPath, 'utf8').replace('Jira: BCIN-8171', `Jira: ${jira}`));
  await expect(readAutomationInput({ runDir: qaRun, feature: 'BCIN-8171-web' })).rejects.toThrow('does not match feature');
});
