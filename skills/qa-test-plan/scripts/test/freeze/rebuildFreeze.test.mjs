import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { rebuildFreeze } from '../../lib/freeze/rebuildFreeze.mjs';
import { freezeDraft } from '../../lib/freeze/freezeDraft.mjs';
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs';

const skillRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const fixture = resolve(skillRoot, 'scripts/test/contract/fixtures/skeleton.md');
const readJson = async path => JSON.parse(await readFile(path, 'utf8'));
const FROZEN_AT = '2026-11-13T08:39:36.227Z';
const PROVENANCE = { session: '83338639-994c-480a-85bc-4a5bbf0f8e1a', line: 199 };
const bulletDraft = '# F\nOwner: o · Jira: BCVE-1\nStatus: skeleton\n\n## Cases\n### Functional\n'
  + '- TC-01 [P0] ★ Smoke (Library-Report / authoring; automate: no)\n'
  + '- TC-02 [P1] Cancel (Library-Report / authoring; automate: yes)\n';

describe('rebuildFreeze', () => {
  let work;
  let featureDir;
  let source;
  beforeEach(async () => {
    work = await mkdtemp(resolve(tmpdir(), 'qa-test-plan-rebuild-'));
    featureDir = resolve(work, 'BCVE-1');
    source = resolve(work, 'first-draft.md');
    await writeFile(source, bulletDraft);
    await mkdir(featureDir);
  });
  afterEach(() => rm(work, { recursive: true, force: true }));

  const rebuild = () => rebuildFreeze({
    featureDir, rebuiltFrom: source, frozenAt: FROZEN_AT, provenance: PROVENANCE,
    now: () => new Date('2026-11-17T00:00:00.000Z'),
  });

  it('writes the source bytes verbatim and a v1 record with the given time and provenance', async () => {
    const result = await rebuild();
    const md = await readFile(resolve(featureDir, 'draft.frozen.md'), 'utf8');
    expect(md).toBe(bulletDraft);
    const record = await readJson(resolve(featureDir, 'draft.frozen.json'));
    expect(result).toEqual({ status: 'rebuilt', record });
    expect(record).toEqual({
      schema: 'qa-test-plan-frozen-draft/v1',
      sha256: createHash('sha256').update(bulletDraft).digest('hex'),
      frozenAt: FROZEN_AT, revision: null, caseIds: ['TC-01', 'TC-02'], caseIdSource: 'plan-reader',
      source: 'rebuilt',
      provenance: { kind: 'rebuilt-from-transcript', ...PROVENANCE, rebuiltAt: '2026-11-17T00:00:00.000Z' },
    });
  });

  it('computes case ids exactly as a normal freeze does', async () => {
    await writeFile(source, await readFile(fixture, 'utf8'));
    const { record } = await rebuild();
    const normalDir = await mkdtemp(resolve(work, 'normal-'));
    await writeFile(resolve(normalDir, 'test-plan.md'), await readFile(fixture, 'utf8'));
    const normal = await freezeDraft({ featureDir: normalDir });
    expect(record.caseIds).toEqual(normal.record.caseIds);
    expect(record.caseIds).toHaveLength(8);
  });

  it.each(['draft.frozen.md', 'draft.frozen.json'])('refuses and writes nothing when %s exists', async name => {
    await writeFile(resolve(featureDir, name), 'earlier freeze');
    await expect(rebuild()).rejects.toThrow(/already exists; a freeze is never overwritten/);
    expect(await readdir(featureDir)).toEqual([name]);
    expect(await readFile(resolve(featureDir, name), 'utf8')).toBe('earlier freeze');
  });

  it('refuses a missing or empty source file', async () => {
    await writeFile(source, '');
    await expect(rebuild()).rejects.toThrow(/--rebuilt-from .*is empty/);
    await rm(source);
    await expect(rebuild()).rejects.toThrow(/--rebuilt-from .*cannot read/);
    expect(await readdir(featureDir)).toEqual([]);
  });

  const failJsonWrite = (beforeFail = async () => {}) => async (path, data, options) => {
    if (!path.endsWith('draft.frozen.json')) return writeFile(path, data, options);
    await beforeFail(path);
    return writeFile(path, data, options);
  };

  it('leaves neither file when the json write fails after the md was written', async () => {
    const write = async (path, data, options) => {
      if (path.endsWith('draft.frozen.json')) throw Object.assign(new Error('disk full'), { code: 'ENOSPC' });
      return writeFile(path, data, options);
    };
    await expect(rebuildFreeze({
      featureDir, rebuiltFrom: source, frozenAt: FROZEN_AT, provenance: PROVENANCE, writeFile: write,
    })).rejects.toThrow(/disk full/);
    expect(await readdir(featureDir)).toEqual([]);
  });

  it('removes only its own md when a json freeze appears between the check and the write', async () => {
    const write = failJsonWrite(path => writeFile(path, 'racing freeze'));
    await expect(rebuildFreeze({
      featureDir, rebuiltFrom: source, frozenAt: FROZEN_AT, provenance: PROVENANCE, writeFile: write,
    })).rejects.toThrow(/EEXIST/);
    expect(await readdir(featureDir)).toEqual(['draft.frozen.json']);
    expect(await readFile(resolve(featureDir, 'draft.frozen.json'), 'utf8')).toBe('racing freeze');
  });

  it('refuses a feature folder that does not exist', async () => {
    await rm(featureDir, { recursive: true });
    await expect(rebuild()).rejects.toThrow(/feature folder/);
  });
});

describe('freeze-draft CLI rebuild mode', () => {
  let work;
  beforeEach(async () => { work = await mkdtemp(resolve(tmpdir(), 'qa-test-plan-rebuild-cli-')); });
  afterEach(() => rm(work, { recursive: true, force: true }));

  const cli = args => spawnSync(process.execPath, ['scripts/freeze-draft.mjs', ...args], {
    cwd: skillRoot, encoding: 'utf8', timeout: NODE_TIMEOUT_MS,
  });
  const args = (overrides = {}) => {
    const flags = { '--rebuilt-from': resolve(work, 'first.md'), '--frozen-at': FROZEN_AT,
      '--provenance': JSON.stringify(PROVENANCE), ...overrides };
    return [work, ...Object.entries(flags).flat()];
  };

  it('writes both files, then refuses a second run without touching them', async () => {
    await writeFile(resolve(work, 'first.md'), bulletDraft);
    const first = cli(args());
    expect(first.stderr).toBe('');
    expect(first.status).toBe(0);
    expect(first.stdout).toMatch(/Rebuilt .*draft\.frozen\.md \(2 cases, frozenAt 2026-11-13T08:39:36\.227Z, sha256 [0-9a-f]{64}\)/);
    expect(await readFile(resolve(work, 'draft.frozen.md'), 'utf8')).toBe(bulletDraft);
    const record = await readJson(resolve(work, 'draft.frozen.json'));
    expect(record).toMatchObject({ frozenAt: FROZEN_AT, provenance: { kind: 'rebuilt-from-transcript', line: 199 } });
    expect(Date.parse(record.provenance.rebuiltAt)).not.toBeNaN();

    const before = await readFile(resolve(work, 'draft.frozen.json'), 'utf8');
    const second = cli(args());
    expect(second.status).toBe(1);
    expect(second.stderr).toMatch(/already exists; a freeze is never overwritten/);
    expect(await readFile(resolve(work, 'draft.frozen.json'), 'utf8')).toBe(before);
  }, 45000);

  it.each([
    [{ '--frozen-at': '2026-11-13 08:39' }, /--frozen-at/],
    [{ '--provenance': '{"line":[1]}' }, /--provenance/],
  ])('rejects bad input %j and writes nothing', async (override, message) => {
    await writeFile(resolve(work, 'first.md'), bulletDraft);
    const result = cli(args(override));
    expect(result.status).toBe(1);
    expect(result.stderr).toMatch(message);
    expect((await readdir(work)).sort()).toEqual(['first.md']);
  }, 45000);
});
