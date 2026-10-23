import { summarize } from './metrics.mjs';
import { renderBenchmark } from './render.mjs';
import { readRuns, writeBenchmark } from './storage.mjs';

export async function generateBenchmark({ root, now = () => new Date(), jira }) {
  const runs = await readRuns(root);
  const instant = now();
  const metrics = summarize(runs, instant);
  let remote;
  try { remote = await jira(runs, { now: instant }); }
  catch { remote = { note: 'Skipped: Jira unavailable (unreachable, timed out, or not configured).' }; }
  return writeBenchmark(root, renderBenchmark(metrics, remote));
}
