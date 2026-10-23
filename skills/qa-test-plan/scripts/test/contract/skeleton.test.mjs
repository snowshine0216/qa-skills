import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { describe, expect, it } from 'vitest';
import { readPlan } from '../../../../../lib/qa-plans/readPlan.mjs';

const skillRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const fixture = resolve(skillRoot, 'scripts/test/contract/fixtures/skeleton.md');

describe('skeleton plan contract', () => {
  it('parses the example and keeps coverage references grounded in case IDs', async () => {
    const text = await readFile(fixture, 'utf8');
    const featureDir = await mkdtemp(resolve(tmpdir(), 'qa-test-plan-contract-'));
    try {
      await writeFile(resolve(featureDir, 'test-plan.md'), text);
      const plan = await readPlan(featureDir);
      const ids = new Set(plan.cases.map(({ id }) => id));

      expect(plan.status).toBe('skeleton');
      expect(plan.header.component).toBe('Unknown');
      expect(plan.categories.map(({ name }) => name)).toEqual([
        'E2E', 'Functional', 'X-Func', 'Error', 'Regression', 'Compatibility',
        'Security', 'i18n', 'Accessibility', 'Performance', 'Out of scope',
      ]);
      expect(plan.categories.filter(({ cases, subcategories }) =>
        !cases.length && !subcategories.some(({ cases: nested }) => nested.length),
      ).every(({ emptyReason }) => Boolean(emptyReason))).toBe(true);
      for (const line of text.split('\n').filter(line => line.startsWith('|'))) {
        if (!line.includes('TC-')) continue;
        for (const id of line.match(/TC-\d+/g) ?? []) expect(ids.has(id)).toBe(true);
      }
      expect(text.split('\n').length).toBeLessThanOrEqual(60 + 1.5 * plan.cases.length);
    } finally {
      await rm(featureDir, { recursive: true, force: true });
    }
  });
});
