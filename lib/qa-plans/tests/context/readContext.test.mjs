import { afterEach, describe, expect, it } from 'vitest';
import { mkdtemp, readFile, rm, symlink, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readContext } from '../../readContext.mjs';
import { contextFixture } from './fixture.mjs';

const roots = [];
afterEach(async () => { await Promise.all(roots.splice(0).map(root => rm(root, { recursive: true, force: true }))); });
async function fixture(options) {
  const root = await mkdtemp(join(tmpdir(), 'qa-context-'));
  roots.push(root);
  return { root, ...await contextFixture(root, options) };
}

it('loads split cases, live results and referenced findings without evidence files', async () => {
  const { runDir } = await fixture({ split: true, state: 'paused: waiting for user' });
  const context = await readContext({ runDir, featureKey: 'BCIN-8171' });
  expect(context.plan.cases.map(item => item.id)).toEqual(['TC-09', 'TC-02', 'TC-12']);
  expect(context.run.runState).toMatchObject({ status: 'paused', reason: 'waiting for user' });
  expect(context.run.defectCandidates[0].verdict).toBe('needs-info');
  expect(context.documents.map(item => item.relativePath)).toContain('cases/e2e.md');
  expect(context.documents.filter(item => item.relativePath.startsWith('findings/'))).toHaveLength(5);
  expect(context.documents.some(item => /\.(png|env)$/.test(item.relativePath))).toBe(false);
});

it('loads a run whose approved plan is under the separate canonical plan root', async () => {
  const { runDir, featureDir } = await fixture({ split: true, separateRoots: true });
  const context = await readContext({ runDir, featureKey: 'BCIN-8171', planDir: featureDir });
  expect(context.planDir).toBe(featureDir);
  expect(context.runFeatureDir).not.toBe(featureDir);
  expect(context.plan.status).toBe('approved');
  expect(context.documents.map(item => item.relativePath)).toContain('cases/e2e.md');
  expect(context.documents.some(item => item.relativePath.startsWith('findings/'))).toBe(true);
  expect(context.documents.map(item => item.relativePath)).toContain('test-results.md');
  expect(context.documents.map(item => item.relativePath)).toContain('findings/issues/I-02-python-query-type-label.md');
});

it('discovers the canonical plan root from a primary worktree run path', async () => {
  const { runDir, featureDir } = await fixture({ split: true, canonicalRoots: true });
  const context = await readContext({ runDir, featureKey: 'BCIN-8171' });
  expect(context.planDir).toBe(featureDir);
  expect(context.runFeatureDir).not.toBe(featureDir);
  expect(context.documents.map(item => item.relativePath)).toContain('test-results.md');
  expect(context.documents.map(item => item.relativePath)).toContain('findings/issues/I-02-python-query-type-label.md');
});

it.each(['BCIN-9999', '../BCIN-8171'])('rejects feature mismatch or invalid identity %s', async featureKey => {
  const { runDir } = await fixture();
  await expect(readContext({ runDir, featureKey })).rejects.toThrow(/feature|identity/);
});

it('checks the plan Jira identity', async () => {
  const { runDir, featureDir } = await fixture();
  const path = join(featureDir, 'test-plan.md');
  await writeFile(path, (await readFile(path, 'utf8')).replace('Jira: BCIN-8171', 'Jira: BCIN-9999'));
  await expect(readContext({ runDir, featureKey: 'BCIN-8171' })).rejects.toThrow(/identity/);
});

it.each(['../../../other/test-plan.md', '/tmp/test-plan.md', 'https://example.com/test-plan.md'])
  ('refuses a plan outside this feature: %s', async target => {
    const { runDir, resultPath } = await fixture();
    await writeFile(resultPath, (await readFile(resultPath, 'utf8')).replace('../../test-plan.md', target));
    await expect(readContext({ runDir, featureKey: 'BCIN-8171' })).rejects.toThrow(/plan.*feature/i);
  });

it.each(['../outside.md', 'findings/../../outside.md', 'https://example.com/a.md', 'findings/a%2fsecret.md'])
  ('refuses an unconfined finding: %s', async target => {
    const { runDir, resultPath } = await fixture();
    await writeFile(resultPath, (await readFile(resultPath, 'utf8')).replaceAll('findings/issues/I-02-python-query-type-label.md', target));
    await expect(readContext({ runDir, featureKey: 'BCIN-8171' })).rejects.toThrow(/finding.*confined/i);
  });

it('fails clearly for an absent referenced finding before returning context', async () => {
  const { runDir } = await fixture();
  await unlink(join(runDir, 'findings/issues/I-03-blank-owner-sort-unstable.md'));
  await expect(readContext({ runDir, featureKey: 'BCIN-8171' })).rejects.toThrow(/I-03.*cannot read/);
});

it('rejects a finding symlink escaping the run', async () => {
  const { root, runDir } = await fixture();
  const path = join(runDir, 'findings/issues/I-03-blank-owner-sort-unstable.md');
  await unlink(path);
  await writeFile(join(root, 'private.md'), 'private');
  await symlink(join(root, 'private.md'), path);
  await expect(readContext({ runDir, featureKey: 'BCIN-8171' })).rejects.toThrow(/outside/);
});

it('ignores pass-row screenshot links and images while retaining linked findings', async () => {
  const { runDir, resultPath } = await fixture();
  const source = await readFile(resultPath, 'utf8');
  await writeFile(resultPath, source.replace('| pass | |', '| pass | [Screenshot](evidence/not-loaded.png) ![inline](evidence/not-loaded-2.png) |'));
  const context = await readContext({ runDir, featureKey: 'BCIN-8171' });
  expect(context.run.results[0].finding).toContain('evidence/not-loaded.png');
  expect(context.documents.filter(item => item.relativePath.startsWith('findings/'))).toHaveLength(5);
  expect(context.documents.some(item => item.relativePath.includes('/evidence/'))).toBe(false);
});

describe('per-platform feature folders', () => {
  it.each([{}, { canonicalRoots: true }])('loads a suffixed folder whose plan Jira is the base key %o', async options => {
    const { runDir, featureDir } = await fixture({ ...options, feature: 'BCIN-8171-web' });
    const context = await readContext({ runDir, featureKey: 'BCIN-8171-web' });
    expect(context).toMatchObject({ featureKey: 'BCIN-8171-web', jiraKey: 'BCIN-8171', planDir: featureDir });
    expect(context.plan.header.jira).toBe('BCIN-8171');
  });

  it('reports the base key as the Jira identity of an unsuffixed folder', async () => {
    const { runDir } = await fixture();
    expect((await readContext({ runDir, featureKey: 'BCIN-8171' })).jiraKey).toBe('BCIN-8171');
  });

  it.each(['BCIN-8171', 'BCIN-8171-ios', 'BCIN-8171-Web', '../BCIN-8171-web'])
  ('rejects a feature key %s that does not name the suffixed folder', async featureKey => {
    const { runDir } = await fixture({ feature: 'BCIN-8171-web' });
    await expect(readContext({ runDir, featureKey })).rejects.toThrow(/feature|identity/);
  });

  it.each(['BCIN-9999', 'BCIN-8171-web'])('rejects plan Jira %s under a suffixed folder', async jira => {
    const { runDir, featureDir } = await fixture({ feature: 'BCIN-8171-web' });
    const path = join(featureDir, 'test-plan.md');
    await writeFile(path, (await readFile(path, 'utf8')).replace('Jira: BCIN-8171', `Jira: ${jira}`));
    await expect(readContext({ runDir, featureKey: 'BCIN-8171-web' })).rejects.toThrow(/identity/);
  });
});
