import { readdir, rename, rm, writeFile } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import { randomUUID } from 'node:crypto';
import { readRun } from '../../../../../lib/qa-plans/readRun.mjs';

async function directories(root) {
  return (await readdir(root, { withFileTypes: true })).filter(entry => entry.isDirectory()).map(entry => entry.name).sort();
}
async function runNames(root) {
  try { return await directories(root); }
  catch (error) { if (error.code === 'ENOENT') return []; throw error; }
}
export async function readRuns(root) {
  const features = (await directories(root)).filter(name => /^[A-Z][A-Z0-9_]*-\d+$/.test(name));
  const groups = await Promise.all(features.map(async feature => {
    const runsRoot = join(root, feature, 'runs');
    const names = await runNames(runsRoot);
    return Promise.all(names.map(async name => {
      const run = await readRun(join(runsRoot, name));
      return { ...run, feature, name, sourcePath: relative(root, run.filePath).split(sep).join('/') };
    }));
  }));
  return groups.flat();
}
export async function writeBenchmark(root, text) {
  const destination = join(root, 'BENCHMARK.md');
  const temporary = join(root, `.BENCHMARK-${randomUUID()}.tmp`);
  try { await writeFile(temporary, text, { flag: 'wx' }); await rename(temporary, destination); }
  finally { await rm(temporary, { force: true }); }
  return destination;
}
