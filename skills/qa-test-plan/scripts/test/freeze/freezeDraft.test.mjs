import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { freezeDraft } from '../../lib/freeze/freezeDraft.mjs';
import { readPlan } from '../../../../../lib/qa-plans/readPlan.mjs';
import { createHash } from 'node:crypto';
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs';

const skillRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const fixture = resolve(skillRoot, 'scripts/test/contract/fixtures/skeleton.md');
const readJson = async path => JSON.parse(await readFile(path, 'utf8'));
const clock = iso => () => new Date(iso);

describe('freezeDraft', () => {
  let dir;
  beforeEach(async () => {
    dir = await mkdtemp(resolve(tmpdir(), 'qa-test-plan-freeze-'));
    await writeFile(resolve(dir, 'test-plan.md'), await readFile(fixture, 'utf8'));
  });
  afterEach(() => rm(dir, { recursive: true, force: true }));

  it('writes a verbatim draft.frozen.md and its record beside the plan', async () => {
    const result = await freezeDraft({ featureDir: dir, now: clock('2026-11-14T01:02:03.000Z') });
    const original = await readFile(resolve(dir, 'test-plan.md'), 'utf8');
    expect(await readFile(resolve(dir, 'draft.frozen.md'), 'utf8')).toBe(original);
    const record = await readJson(resolve(dir, 'draft.frozen.json'));
    expect(result).toEqual({ status: 'frozen', record, warnings: [] });
    expect(record).toMatchObject({
      schema: 'qa-test-plan-frozen-draft/v1', frozenAt: '2026-11-14T01:02:03.000Z',
      revision: null, source: 'test-plan.md',
    });
    expect(record.caseIds).toEqual((await readPlan(dir)).cases.map(({ id }) => id));
  });

  it('takes the revision from CURRENT-REVISION.json and accepts another draft path', async () => {
    await writeFile(resolve(dir, 'CURRENT-REVISION.json'), JSON.stringify({ revision: '20261025-r2' }));
    await mkdir(resolve(dir, 'drafts'));
    await writeFile(resolve(dir, 'drafts/main-draft.md'), '## Cases\n- TC-04 [P1] Only\n');
    await freezeDraft({ featureDir: dir, source: 'drafts/main-draft.md', now: clock('2026-11-14T00:00:00Z') });
    const record = await readJson(resolve(dir, 'draft.frozen.json'));
    expect(record).toMatchObject({ revision: '20261025-r2', source: 'drafts/main-draft.md', caseIds: ['TC-04'] });
  });

  it('reads case ids from linked case files the way the plan reader does', async () => {
    const plan = await readFile(fixture, 'utf8');
    const [head, rest] = plan.split('### Functional\n');
    const tail = rest.slice(rest.indexOf('\n### '));
    const functional = rest.slice(0, rest.indexOf('\n### ') + 1);
    await mkdir(resolve(dir, 'cases'));
    await writeFile(resolve(dir, 'cases/functional.md'), `### Functional\n${functional}`);
    await writeFile(resolve(dir, 'test-plan.md'), `${head}### Functional\n[Functional cases](cases/functional.md)\n${tail}`);

    const { record } = await freezeDraft({ featureDir: dir });

    expect(record.caseIdSource).toBe('plan-reader');
    expect(record.caseIds).toEqual((await readPlan(dir)).cases.map(({ id }) => id));
    expect(record.caseIds).toContain('TC-02');
  });

  it('records the hashes of the feature model files and the base files when model/ exists', async () => {
    await mkdir(resolve(dir, 'model/out'), { recursive: true });
    await writeFile(resolve(dir, 'model/DE.tla'), '---- MODULE DE ----\nEXTENDS ReportWorkingInstance\n====\n');
    await writeFile(resolve(dir, 'model/coverage.md'), '| From | Step | To | Covered by |\n');
    await writeFile(resolve(dir, 'model/out/report.md'), 'run output, not a model file');
    const sha = text => createHash('sha256').update(text).digest('hex');
    const baseDir = resolve(skillRoot, 'references/models/report-editor');

    const { record } = await freezeDraft({ featureDir: dir });

    expect(record.model).toMatchObject({ surface: 'report-editor', contract: 'R1' });
    expect(record.model.feature).toEqual({
      'DE.tla': sha('---- MODULE DE ----\nEXTENDS ReportWorkingInstance\n====\n'),
      'coverage.md': sha('| From | Step | To | Covered by |\n'),
    });
    expect(record.model.base).toEqual({
      'ReportWorkingInstance.tla': sha(await readFile(resolve(baseDir, 'ReportWorkingInstance.tla'))),
      'view.ts': sha(await readFile(resolve(baseDir, 'view.ts'))),
      'ReportWorkingInstance.cfg': sha(await readFile(resolve(baseDir, 'ReportWorkingInstance.cfg'))),
    });
    expect((await readJson(resolve(dir, 'draft.frozen.json'))).model).toEqual(record.model);
  });

  it('records no surface and no base hashes when no model module extends a registered base', async () => {
    await mkdir(resolve(dir, 'model'));
    await writeFile(resolve(dir, 'model/X.tla'), '---- MODULE X ----\nEXTENDS Naturals\n====\n');

    const { record } = await freezeDraft({ featureDir: dir });

    expect(record.model).toMatchObject({ surface: null, contract: null, base: {} });
    expect(record.model.surfaceReason).toMatch(/no \.tla module in model\/ EXTENDS a registered base/);
    expect(Object.keys(record.model.feature)).toEqual(['X.tla']);
  });

  it('returns a warning when model/ holds .tla files but no surface resolves, and none when it does', async () => {
    await mkdir(resolve(dir, 'model'));
    await writeFile(resolve(dir, 'model/X.tla'), '---- MODULE X ----\nEXTENDS Naturals\n====\n');
    const { warnings } = await freezeDraft({ featureDir: dir });
    expect(warnings).toEqual([expect.stringMatching(/model\/ has \.tla files but no registered surface/)]);
  });

  it('records no surface reason when model/ has no .tla file', async () => {
    await mkdir(resolve(dir, 'model'));
    await writeFile(resolve(dir, 'model/coverage.md'), 'x');
    const { record, warnings } = await freezeDraft({ featureDir: dir });
    expect(record.model).not.toHaveProperty('surfaceReason');
    expect(warnings).toEqual([]);
  });

  it('records no model when the feature folder has no model/', async () => {
    const { record } = await freezeDraft({ featureDir: dir });
    expect(record).not.toHaveProperty('model');
  });

  it('never overwrites an existing freeze and appends a note instead', async () => {
    await freezeDraft({ featureDir: dir, now: clock('2026-11-14T00:00:00.000Z') });
    const firstMd = await readFile(resolve(dir, 'draft.frozen.md'), 'utf8');
    const firstJson = await readFile(resolve(dir, 'draft.frozen.json'), 'utf8');
    await writeFile(resolve(dir, 'test-plan.md'), `${firstMd}\n- edited by owner\n`);

    const result = await freezeDraft({ featureDir: dir, now: clock('2026-11-15T00:00:00.000Z') });

    expect(result.status).toBe('already-frozen');
    expect(result.note).toMatchObject({
      event: 'freeze-skipped', changedSinceFreeze: true, at: '2026-11-15T00:00:00.000Z',
    });
    expect(await readFile(resolve(dir, 'draft.frozen.md'), 'utf8')).toBe(firstMd);
    expect(await readFile(resolve(dir, 'draft.frozen.json'), 'utf8')).toBe(firstJson);
    const notes = (await readFile(resolve(dir, 'draft.frozen.notes.jsonl'), 'utf8')).trim().split('\n');
    expect(notes.map(line => JSON.parse(line))).toEqual([result.note]);
  });

  it('refuses a draft path outside the feature folder', async () => {
    await expect(freezeDraft({ featureDir: dir, source: '../elsewhere.md' }))
      .rejects.toThrow(/outside the feature folder/);
  });

  it('fails clearly when the draft does not exist', async () => {
    await expect(freezeDraft({ featureDir: dir, source: 'missing.md' })).rejects.toThrow(/cannot read draft/);
  });
});

describe('freeze-draft CLI', () => {
  const cli = args => spawnSync(process.execPath, ['scripts/freeze-draft.mjs', ...args], {
    cwd: skillRoot, encoding: 'utf8', timeout: NODE_TIMEOUT_MS,
  });

  it('freezes, then reports an existing freeze without failing', async () => {
    const dir = await mkdtemp(resolve(tmpdir(), 'qa-test-plan-freeze-cli-'));
    try {
      await writeFile(resolve(dir, 'test-plan.md'), await readFile(fixture, 'utf8'));
      const first = cli([dir]);
      expect(first.status).toBe(0);
      expect(first.stdout).toMatch(/Froze .*draft\.frozen\.md \(8 cases\)/);
      const second = cli([dir]);
      expect(second.status).toBe(0);
      expect(second.stdout).toMatch(/already frozen/);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }, 45000);

  it('prints a warning on stderr when model/ holds .tla files but no surface resolves', async () => {
    const dir = await mkdtemp(resolve(tmpdir(), 'qa-test-plan-freeze-cli-'));
    try {
      await writeFile(resolve(dir, 'test-plan.md'), await readFile(fixture, 'utf8'));
      await mkdir(resolve(dir, 'model'));
      await writeFile(resolve(dir, 'model/X.tla'), '---- MODULE X ----\nEXTENDS Naturals\n====\n');
      const result = cli([dir]);
      expect(result.status).toBe(0);
      expect(result.stderr).toMatch(/warning: model\/ has \.tla files but no registered surface/);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }, 45000);

  it('exits 1 with usage when the feature folder is missing', () => {
    const result = cli([]);
    expect(result.status).toBe(1);
    expect(result.stderr).toMatch(/Usage: node skills\/qa-test-plan\/scripts\/freeze-draft\.mjs/);
  });
});
