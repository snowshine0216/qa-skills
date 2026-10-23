import { link, mkdtemp, readFile, rm, mkdir, symlink, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { createMapByXMindMark } from '@markxmind/markxmind-core';
import JSZip from 'jszip';
import { readPlan } from '../../../../../lib/qa-plans/readPlan.mjs';
import { planToXmindmark } from '../../lib/xmind/planToXmindmark.mjs';
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs';

const repositoryRoot = resolve(import.meta.dirname, '../../../../../');
const fixtures = join(repositoryRoot, 'lib/qa-plans/tests/fixtures');

function topicTitles(topic) {
  return (topic.children?.attached ?? []).map(child => ({
    title: child.title,
    children: topicTitles(child),
  }));
}

async function loadPlan(name) {
  const dir = await mkdtemp(join(tmpdir(), 'qa-plan-xmind-'));
  const source = join(fixtures, `${name}.test-plan.md`);
  await writeFile(join(dir, 'test-plan.md'), await readFile(source, 'utf8'));
  if (name === 'split') {
    await mkdir(join(dir, 'cases'));
    for (const category of ['e2e', 'functional']) {
      const path = join(fixtures, 'split', 'cases', `${category}.md`);
      await writeFile(join(dir, 'cases', `${category}.md`), await readFile(path, 'utf8'));
    }
  }
  return { dir, plan: await readPlan(dir) };
}

describe('planToXmindmark', () => {
  it('maps a skeleton golden with ordered categories, subcategories, cases, and empty categories', async () => {
    const { dir, plan } = await loadPlan('skeleton');
    try {
      const sheet = createMapByXMindMark(planToXmindmark(plan));
      const tree = topicTitles(sheet.rootTopic);
      expect(tree.map(({ title }) => title)).toEqual(plan.categories.map(({ name }) => name));
      const emptyCategory = plan.categories.find(category => !category.cases.length && !category.subcategories.length);
      expect(tree.find(({ title }) => title === emptyCategory.name)).toEqual({ title: emptyCategory.name, children: [] });
      expect(tree.find(({ title }) => title === 'E2E').children).toContainEqual({
        title: 'Object selection journey',
        children: [{ title: 'TC-01 [P0] Browse metadata, add an object, apply and run the report', children: [] }],
      });
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('maps detailed golden steps and expected results beneath each case', async () => {
    const { dir, plan } = await loadPlan('detailed');
    try {
      const sheet = createMapByXMindMark(planToXmindmark(plan));
      const tree = topicTitles(sheet.rootTopic);
      const caseTopic = tree.flatMap(category => category.children)
        .flatMap(subcategory => subcategory.children)
        .find(({ title }) => title.startsWith('TC-01 '));
      expect(caseTopic.children).toContainEqual({
        title: '1. Open the object browser and go to `FLD_OB_MIXED`.',
        children: [{ title: 'The grid shows Type, Owner, Modified, Access for every row.', children: [] }],
      });
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('combines linked case files into the same category tree', async () => {
    const { dir, plan } = await loadPlan('split');
    try {
      const tree = topicTitles(createMapByXMindMark(planToXmindmark(plan)).rootTopic);
      const collectCases = nodes => nodes.flatMap(node => [
        ...(node.title.startsWith('TC-') ? [node.title] : []),
        ...collectCases(node.children),
      ]);
      const cases = collectCases(tree);
      expect(cases).toEqual(plan.cases.map(testCase => `${testCase.id} [${testCase.priority}] ${testCase.title}`));
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('writes a valid XMind archive from explicit feature and output paths', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'qa-plan-xmind-cli-'));
    const featureDir = join(dir, 'feature');
    const output = join(dir, 'exports', 'plan.xmind');
    await mkdir(join(featureDir, 'cases'), { recursive: true });
    const source = await readFile(join(fixtures, 'split.test-plan.md'), 'utf8');
    const e2eSource = await readFile(join(fixtures, 'split', 'cases', 'e2e.md'), 'utf8');
    const functionalSource = await readFile(join(fixtures, 'split', 'cases', 'functional.md'), 'utf8');
    await writeFile(join(featureDir, 'test-plan.md'), source);
    await writeFile(join(featureDir, 'cases', 'e2e.md'), e2eSource);
    await writeFile(join(featureDir, 'cases', 'functional.md'), functionalSource);
    try {
      const entrypoint = join(repositoryRoot, 'skills/qa-test-plan/scripts/xmind.mjs');
      const result = spawnSync(process.execPath, [entrypoint, featureDir, output], { encoding: 'utf8', timeout: NODE_TIMEOUT_MS });
      expect(result.status).toBe(0);
      const archive = await JSZip.loadAsync(await readFile(output));
      expect(archive.file('content.json')).not.toBeNull();
      expect(await readFile(join(featureDir, 'test-plan.md'), 'utf8')).toBe(source);
      expect(await readFile(join(featureDir, 'cases', 'e2e.md'), 'utf8')).toBe(e2eSource);
      expect(await readFile(join(featureDir, 'cases', 'functional.md'), 'utf8')).toBe(functionalSource);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('refuses non-XMind output paths without changing the plan or split case files', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'qa-plan-xmind-path-'));
    const featureDir = join(dir, 'feature');
    const output = join(featureDir, 'test-plan.md');
    await mkdir(join(featureDir, 'cases'), { recursive: true });
    const source = await readFile(join(fixtures, 'split.test-plan.md'));
    const caseSource = await readFile(join(fixtures, 'split', 'cases', 'e2e.md'));
    await writeFile(join(featureDir, 'test-plan.md'), source);
    await writeFile(join(featureDir, 'cases', 'e2e.md'), caseSource);
    await writeFile(join(featureDir, 'cases', 'functional.md'), await readFile(join(fixtures, 'split', 'cases', 'functional.md')));
    try {
      const entrypoint = join(repositoryRoot, 'skills/qa-test-plan/scripts/xmind.mjs');
      const result = spawnSync(process.execPath, [entrypoint, featureDir, output], { encoding: 'utf8', timeout: NODE_TIMEOUT_MS });
      expect(result.status).toBe(1);
      expect(result.stderr).toContain('.xmind');
      expect(await readFile(join(featureDir, 'test-plan.md'))).toEqual(source);
      expect(await readFile(join(featureDir, 'cases', 'e2e.md'))).toEqual(caseSource);
      expect(await readFile(output)).toEqual(source);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it.each([
    ['symlink', 'test-plan.md'],
    ['hardlink', 'test-plan.md'],
    ['symlink', 'cases/e2e.md'],
    ['hardlink', 'cases/e2e.md'],
  ])('refuses an XMind output %s alias to source %s', async (alias, sourceName) => {
    const dir = await mkdtemp(join(tmpdir(), 'qa-plan-xmind-alias-'));
    const featureDir = join(dir, 'feature');
    const sourcePath = join(featureDir, sourceName);
    const output = join(dir, 'alias.xmind');
    await mkdir(join(featureDir, 'cases'), { recursive: true });
    const planSource = await readFile(join(fixtures, 'split.test-plan.md'));
    await writeFile(join(featureDir, 'test-plan.md'), planSource);
    const source = sourceName === 'test-plan.md'
      ? planSource
      : await readFile(join(fixtures, 'split', 'cases', 'e2e.md'));
    await writeFile(sourcePath, source);
    await writeFile(join(featureDir, 'cases', 'functional.md'), await readFile(join(fixtures, 'split', 'cases', 'functional.md')));
    if (alias === 'symlink') await symlink(sourcePath, output);
    else await link(sourcePath, output);
    try {
      const entrypoint = join(repositoryRoot, 'skills/qa-test-plan/scripts/xmind.mjs');
      const result = spawnSync(process.execPath, [entrypoint, featureDir, output], { encoding: 'utf8', timeout: NODE_TIMEOUT_MS });
      expect(result.status).toBe(1);
      expect(result.stderr).toMatch(/same file|alias|source/i);
      expect(await readFile(sourcePath)).toEqual(source);
      expect(await readFile(output)).toEqual(source);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
