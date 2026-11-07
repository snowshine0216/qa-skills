import { readdir } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import { readRunText, parseRun } from '../readRun.mjs';
import { parseRunHeader } from '../results/header.mjs';
import { maskMarkdown } from '../markdown.mjs';
import { readCandidateEvidence } from './candidates.mjs';
import { readLineage } from './lineage.mjs';
import { timestamp } from './timestamp.mjs';
import { featureFolderKey } from '../featureFolder.mjs';

export { summarizeRuns } from './summarize.mjs';
export { timestamp } from './timestamp.mjs';

const IN_PROGRESS = ['running', 'paused'];

async function directories(path) {
  return (await readdir(path, { withFileTypes: true })).filter(entry => entry.isDirectory()).map(entry => entry.name).sort();
}

async function rootFeatures(root) {
  try { return (await directories(root)).filter(name => featureFolderKey(name) !== null); }
  catch (error) { throw new Error(`Cannot read qa-plans root ${root} (${error.code ?? error.message})`); }
}

async function runNames(runsRoot) {
  try { return await directories(runsRoot); }
  catch (error) { if (error.code === 'ENOENT') return []; throw error; }
}

const portable = (root, path) => relative(root, path).split(sep).join('/');

// A run either parses into a dated record or becomes a skipped entry; one bad run never stops the others.
async function readOne(root, feature, name, window) {
  const runDir = join(root, feature, 'runs', name);
  const sourcePath = portable(root, join(runDir, 'test-results.md'));
  try {
    const input = await readRunText(runDir);
    const header = maskMarkdown(input.text.replace(/\r\n?/g, '\n')).split(/^## /m)[0];
    const time = timestamp(parseRunHeader(header, input.filePath).timestamp, input.filePath);
    if (!inWindow(time, window)) return {};
    const run = parseRun(input);
    const lineage = await readLineage(root, runDir, feature, name);
    const candidateEvidence = await readCandidateEvidence(root, runDir, run.defectCandidates);
    return { run: { ...run, feature, name, lineage, candidateEvidence, sourcePath, time, startedAt: new Date(time).toISOString(),
      inProgress: IN_PROGRESS.includes(run.runState.status) } };
  } catch (error) {
    return { skipped: { feature, name, sourcePath, error: error.message } };
  }
}

// A run belongs to the window holding its Run: start; start is inclusive, end exclusive. No bound means unbounded.
export function inWindow(time, { start, end } = {}) {
  return (start === undefined || time >= Date.parse(start)) && (end === undefined || time < Date.parse(end));
}

// Read-only: lists and reads run files, never writes the qa-plans tree.
export async function readRunsInWindow(root, window = {}) {
  const features = await rootFeatures(root);
  const groups = await Promise.all(features.map(async feature =>
    Promise.all((await runNames(join(root, feature, 'runs'))).map(name => readOne(root, feature, name, window)))));
  const results = groups.flat();
  return {
    runs: results.filter(result => result.run && inWindow(result.run.time, window)).map(result => result.run),
    skipped: results.filter(result => result.skipped).map(result => result.skipped),
  };
}
