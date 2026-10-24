import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { describe, expect, it } from 'vitest';
import { readPlan } from '../../../../../lib/qa-plans/readPlan.mjs';

const skillRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const fixtureWithRunOrder = resolve(skillRoot, 'scripts/test/contract/fixtures/with-run-order.md');

describe('test plan with Run order section', () => {
  it('parses Run order groups with parallel/serial modes and dependencies', async () => {
    const text = await readFile(fixtureWithRunOrder, 'utf8');
    const featureDir = await mkdtemp(resolve(tmpdir(), 'qa-test-plan-runorder-'));
    try {
      await writeFile(resolve(featureDir, 'test-plan.md'), text);
      const plan = await readPlan(featureDir);

      expect(plan.status).toBe('approved');
      expect(plan.runOrder).toBeDefined();
      expect(plan.runOrder.groups).toHaveLength(2);

      expect(plan.runOrder.groups[0]).toEqual({
        id: 'G1',
        mode: 'sequential',
        cases: ['TC-01'],
        fixtureNotes: 'shared auth session',
      });

      expect(plan.runOrder.groups[1]).toEqual({
        id: 'G2',
        mode: 'parallel',
        cases: ['TC-02', 'TC-03'],
        fixtureNotes: 'each lane has independent counter',
        after: 'G1',
      });
    } finally {
      await rm(featureDir, { recursive: true, force: true });
    }
  });

  it('returns undefined runOrder when section is absent', async () => {
    const text = await readFile(
      resolve(skillRoot, 'scripts/test/contract/fixtures/skeleton.md'),
      'utf8'
    );
    const featureDir = await mkdtemp(resolve(tmpdir(), 'qa-test-plan-norunorder-'));
    try {
      await writeFile(resolve(featureDir, 'test-plan.md'), text);
      const plan = await readPlan(featureDir);

      expect(plan.runOrder).toBeUndefined();
    } finally {
      await rm(featureDir, { recursive: true, force: true });
    }
  });
});
