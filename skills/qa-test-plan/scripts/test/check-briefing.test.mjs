import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { NODE_TIMEOUT_MS } from '../../../../test-support/childTimeouts.mjs';

const skillRoot = resolve(import.meta.dirname, '../..');
const fixtures = join(skillRoot, 'scripts/test/contract/fixtures');

function runCheck(args) {
  return spawnSync(process.execPath, ['scripts/check-briefing.mjs', ...args], {
    cwd: skillRoot, encoding: 'utf8', timeout: NODE_TIMEOUT_MS,
  });
}

async function featureDir(briefingText, planText) {
  const dir = await mkdtemp(join(tmpdir(), 'qa-test-plan-briefing-'));
  await writeFile(join(dir, 'test-plan.md'), planText ?? await readFile(join(fixtures, 'skeleton.md'), 'utf8'));
  if (briefingText !== null) await writeFile(join(dir, 'briefing.md'), briefingText);
  return dir;
}

async function freezeSkeleton(dir) {
  await writeFile(join(dir, 'draft.frozen.md'), await readFile(join(fixtures, 'skeleton.md'), 'utf8'));
  const caseIds = ['TC-01', 'TC-07', 'TC-02', 'TC-08', 'TC-04', 'TC-06', 'TC-05', 'TC-03'];
  await writeFile(join(dir, 'draft.frozen.json'), JSON.stringify({ schema: 'qa-test-plan-frozen-draft/v1', caseIds }));
}

const REPURPOSED_TC05 = '- TC-05 [P2] Export the grid to PDF in landscape (Library-Dashboard-ModernGridViz / consumption; automate: no: new scope)';

describe('check-briefing CLI', () => {
  it('accepts the paired skeleton and briefing fixtures', async () => {
    const dir = await featureDir(await readFile(join(fixtures, 'briefing.md'), 'utf8'));
    try {
      const result = runCheck([dir]);
      expect(JSON.parse(result.stdout)).toEqual({ ok: true, problems: [] });
      expect(result.status).toBe(0);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('fails when the feature folder has no briefing', async () => {
    const dir = await featureDir(null);
    try {
      const result = runCheck([dir]);
      expect(JSON.parse(result.stdout)).toEqual({ ok: false, problems: ['briefing.md is missing'] });
      expect(result.status).toBe(1);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('accepts a plan whose ids match the frozen draft', async () => {
    const dir = await featureDir(await readFile(join(fixtures, 'briefing.md'), 'utf8'));
    try {
      await freezeSkeleton(dir);
      const result = runCheck([dir]);
      expect(JSON.parse(result.stdout)).toEqual({ ok: true, problems: [] });
      expect(result.status).toBe(0);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('fails when a frozen-draft id names a different case in the plan', async () => {
    const skeleton = await readFile(join(fixtures, 'skeleton.md'), 'utf8');
    const planText = skeleton.replace(/^- TC-05 .*$/m, REPURPOSED_TC05);
    const dir = await featureDir(await readFile(join(fixtures, 'briefing.md'), 'utf8'), planText);
    try {
      await freezeSkeleton(dir);
      const result = runCheck([dir]);
      const { ok, problems } = JSON.parse(result.stdout);
      expect(ok).toBe(false);
      expect(problems).toHaveLength(1);
      expect(problems[0]).toMatch(/^TC-05 is reused: .*"Review platform coverage with owner".*"Export the grid to PDF in landscape".*give the new case TC-09$/);
      expect(result.status).toBe(1);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('checks reused ids even when the briefing is missing', async () => {
    const skeleton = await readFile(join(fixtures, 'skeleton.md'), 'utf8');
    const dir = await featureDir(null, skeleton.replace(/^- TC-05 .*$/m, REPURPOSED_TC05));
    try {
      await freezeSkeleton(dir);
      const { problems } = JSON.parse(runCheck([dir]).stdout);
      expect(problems[0]).toBe('briefing.md is missing');
      expect(problems[1]).toMatch(/^TC-05 is reused: /);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('reports a broken draft.frozen.json and still checks reused ids from the markdown titles', async () => {
    const skeleton = await readFile(join(fixtures, 'skeleton.md'), 'utf8');
    const dir = await featureDir(await readFile(join(fixtures, 'briefing.md'), 'utf8'), skeleton.replace(/^- TC-05 .*$/m, REPURPOSED_TC05));
    try {
      await freezeSkeleton(dir);
      await writeFile(join(dir, 'draft.frozen.json'), '{"caseIds": [');
      const result = runCheck([dir]);
      expect(result.stderr).toBe('');
      const { ok, problems } = JSON.parse(result.stdout);
      expect(ok).toBe(false);
      expect(problems[0]).toBe('draft.frozen.json is not valid JSON');
      expect(problems[1]).toMatch(/^TC-05 is reused: .*give the new case TC-09$/);
      expect(problems).toHaveLength(2);
      expect(result.status).toBe(1);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('accepts a fixture plan with a behavior model whose briefing embeds its arrow table', () => {
    const result = runCheck([join(fixtures, 'with-model')]);
    expect(JSON.parse(result.stdout)).toEqual({ ok: true, problems: [] });
    expect(result.status).toBe(0);
  });

  it('fails when the briefing arrow table drifts from model/coverage.md', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'qa-test-plan-briefing-model-'));
    try {
      await cp(join(fixtures, 'with-model'), dir, { recursive: true });
      const coverage = join(dir, 'model/coverage.md');
      await writeFile(coverage, (await readFile(coverage, 'utf8')).replace('| DE editor open over matches saved | TC-01 |', '| DE editor open over matches saved | TC-02 |'));
      const result = runCheck([dir]);
      expect(JSON.parse(result.stdout)).toEqual({ ok: false, problems: [
        'briefing.md arrow table says "TC-01" for "Editor live, matches saved" --[you start creating or editing a derived element]--> "DE editor open over matches saved"; model/coverage.md says "TC-02"',
      ] });
      expect(result.status).toBe(1);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  // model/coverage.md's Results table (| Result | Kind | Went to |) is check-model-coverage's business; the briefing
  // copies the arrow table only.
  it('compares the arrow table only: a changed Results table in model/coverage.md does not affect it', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'qa-test-plan-briefing-results-'));
    try {
      await cp(join(fixtures, 'with-model'), dir, { recursive: true });
      const coverage = join(dir, 'model/coverage.md');
      const text = await readFile(coverage, 'utf8');
      expect(text).toContain('| Result | Kind | Went to |');
      await writeFile(coverage, text.replace('| INV_ASK | base-rule | BG-10 |\n', '').replace('| INV_NOLOSS | base-rule | BG-11 |', '| INV_NOLOSS | base-rule | Q1 |'));
      const result = runCheck([dir]);
      expect(JSON.parse(result.stdout)).toEqual({ ok: true, problems: [] });
      expect(result.status).toBe(0);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('exits 2 with usage when no feature folder is given', () => {
    const result = runCheck([]);
    expect(result.status).toBe(2);
    expect(result.stderr).toMatch(/Usage: node skills\/qa-test-plan\/scripts\/check-briefing\.mjs <feature-dir>/);
  });
});
