import { afterEach, expect, it } from 'vitest';
import { symlink, unlink } from 'node:fs/promises';
import { readPlan } from '../readPlan.mjs';
import { featureFixture, putFile, splitFiles } from './helpers.mjs';

const cleanups = [];
afterEach(async () => { await Promise.all(cleanups.splice(0).map(cleanup => cleanup())); });

async function fixture(name) {
  const loaded = await featureFixture(name);
  cleanups.push(loaded.cleanup);
  return loaded;
}

it.each([['skeleton', 'skeleton', 13], ['detailed', 'detailed', 5]])(
  'loads the %s golden through the real feature-directory boundary', async (name, status, count) => {
    const { dir } = await fixture(name);
    const plan = await readPlan(dir);
    expect(plan.status).toBe(status);
    expect(plan.cases).toHaveLength(count);
    expect(plan.header.jira).toBe('BCIN-8171');
  },
);

it('loads linked category files from the feature directory', async () => {
  const { dir } = await fixture('split');
  await Promise.all(Object.entries(await splitFiles()).map(([name, text]) => putFile(dir, name, text)));
  const plan = await readPlan(dir);
  expect(plan.cases.map(item => item.id)).toEqual(['TC-09', 'TC-02', 'TC-12']);
  expect(plan.categories[2].emptyReason).toBe('permissions are unchanged.');
});

it.each(['../outside.md', 'cases/../../outside.md', '/tmp/outside.md', 'https://example.org/cases/a.md'])(
  'rejects an unconfined case link: %s', async target => {
    const { dir, text, filePath } = await fixture('split');
    await putFile(dir, 'test-plan.md', text.replace('cases/e2e.md', target));
    await expect(readPlan(dir)).rejects.toThrow(filePath);
    await expect(readPlan(dir)).rejects.toThrow('confined');
  },
);

it('rejects a linked category symlink escaping the feature folder', async () => {
  const { dir } = await fixture('split');
  const outside = await fixture('detailed');
  await putFile(dir, 'cases/functional.md', '#### Empty\n');
  await symlink(outside.filePath, `${dir}/cases/e2e.md`);
  await expect(readPlan(dir)).rejects.toThrow('cases/e2e.md');
  await expect(readPlan(dir)).rejects.toThrow('outside feature folder');
});

it('names an absent plan or category file in read failures', async () => {
  const { dir, filePath } = await fixture('split');
  await putFile(dir, 'cases/functional.md', '#### Empty\n');
  await expect(readPlan(dir)).rejects.toThrow(`${dir}/cases/e2e.md`);
  await unlink(filePath);
  await expect(readPlan(dir)).rejects.toThrow(filePath);
  await expect(readPlan(dir)).rejects.toThrow('cannot read file');
});
