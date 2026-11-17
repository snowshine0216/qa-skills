import { describe, expect, it } from 'vitest';
import { planCopy } from '../../lib/featureDir/planCopy.mjs';

const files = entries => new Map(Object.entries(entries));

describe('planCopy', () => {
  it('copies new and changed files and skips identical ones', () => {
    const plan = planCopy({
      source: files({ 'test-plan.md': 'b', 'briefing.md': 'x', 'cases/functional.md': 'n' }),
      dest: files({ 'test-plan.md': 'a', 'briefing.md': 'x' }),
      mode: 'sync',
    });
    expect(plan).toEqual({ copy: ['cases/functional.md', 'test-plan.md'], unchanged: ['briefing.md'], conflicts: [] });
  });

  it('never overwrites a different frozen draft when syncing', () => {
    const plan = planCopy({
      source: files({ 'draft.frozen.md': 'new', 'draft.frozen.json': 'new', 'test-plan.md': 'b' }),
      dest: files({ 'draft.frozen.md': 'old', 'draft.frozen.json': 'old' }),
      mode: 'sync',
    });
    expect(plan.conflicts).toEqual(['draft.frozen.json', 'draft.frozen.md']);
  });

  it('copies a frozen draft the destination does not have yet', () => {
    const plan = planCopy({ source: files({ 'draft.frozen.md': 'h' }), dest: files({}), mode: 'sync' });
    expect(plan).toEqual({ copy: ['draft.frozen.md'], unchanged: [], conflicts: [] });
  });

  it('protects every differing destination file when seeding', () => {
    const plan = planCopy({
      source: files({ 'test-plan.md': 'canonical', 'briefing.md': 'b' }),
      dest: files({ 'test-plan.md': 'local edit' }),
      mode: 'seed',
    });
    expect(plan).toEqual({ copy: ['briefing.md'], unchanged: [], conflicts: ['test-plan.md'] });
  });

  it('rejects an unknown mode', () => {
    expect(() => planCopy({ source: files({}), dest: files({}), mode: 'move' })).toThrow(/mode/);
  });
});
