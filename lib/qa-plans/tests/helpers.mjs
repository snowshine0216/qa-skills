import { mkdtemp, readFile, rm, writeFile, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

export async function featureFixture(name) {
  const dir = await mkdtemp(join(tmpdir(), 'qa-plan-reader-'));
  const text = await readFile(new URL(`fixtures/${name}.test-plan.md`, import.meta.url), 'utf8');
  const filePath = join(dir, 'test-plan.md');
  await writeFile(filePath, text);
  return { dir, filePath, text, cleanup: () => rm(dir, { recursive: true, force: true }) };
}

export async function putFile(dir, name, text) {
  const filePath = join(dir, name);
  await mkdir(dirname(filePath), { recursive: true });
  await writeFile(filePath, text);
  return filePath;
}

export async function splitFiles() {
  return Object.fromEntries(await Promise.all(['e2e', 'functional'].map(async category => [
    `cases/${category}.md`,
    await readFile(new URL(`fixtures/split/cases/${category}.md`, import.meta.url), 'utf8'),
  ])));
}
