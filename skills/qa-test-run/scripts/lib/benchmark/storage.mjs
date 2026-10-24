import { rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { readRunsInWindow } from '../../../../../lib/qa-plans/run-reader/readRuns.mjs';

// The shared qa-plans reader isolates bad runs; the benchmark still refuses to report over a malformed run.
export async function readRuns(root) {
  const { runs, skipped } = await readRunsInWindow(root);
  if (skipped.length) throw new Error(skipped.map(entry => entry.error).join('\n'));
  return runs;
}
export async function writeBenchmark(root, text) {
  const destination = join(root, 'BENCHMARK.md');
  const temporary = join(root, `.BENCHMARK-${randomUUID()}.tmp`);
  try { await writeFile(temporary, text, { flag: 'wx' }); await rename(temporary, destination); }
  finally { await rm(temporary, { force: true }); }
  return destination;
}
