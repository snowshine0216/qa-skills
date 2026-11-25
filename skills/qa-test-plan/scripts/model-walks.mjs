// Turns a feature module's full TLC state graph into a few short test walks that together take the model arrows
// the plan maps to cases (model/coverage.md "Covered by" holds a TC id), or every base x feature arrow with --all.
// Writes <feature-dir>/model/walks.md and <feature-dir>/formal/walks.json (formal-walks/v1) and prints a one-line
// JSON summary. Exit 0 when every target arrow is covered, 1 when some stay uncovered, 2 on a usage or layout
// error. I/O only; the logic lives in lib/model/ (walks.mjs, walksRecord.mjs, walksMarkdown.mjs).
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { NO_TABLE, parseCoverage } from './lib/model/coverageTable.mjs';
import { LayoutError, loadModel, locate } from './lib/model/graphIo.mjs';
import { arrowKey, arrowOf, modelArrows } from './lib/model/modelArrows.mjs';
import { buildWalks } from './lib/model/walks.mjs';
import { walksMarkdown } from './lib/model/walksMarkdown.mjs';
import { walksRecord, walksSummary } from './lib/model/walksRecord.mjs';

const USAGE = 'Usage: node skills/qa-test-plan/scripts/model-walks.mjs <feature-dir> [--all] [--max-steps n]';
const DEFAULT_MAX_STEPS = 12;

// { dir, all, maxSteps } or null on a usage error.
function parseArgs([dir, ...flags]) {
  if (!dir || dir.startsWith('--')) return null;
  const at = flags.indexOf('--max-steps');
  const maxSteps = at < 0 ? DEFAULT_MAX_STEPS : Number(flags[at + 1]);
  const rest = at < 0 ? flags : flags.filter((_, k) => k !== at && k !== at + 1);
  if (!Number.isInteger(maxSteps) || maxSteps < 1 || rest.some(flag => flag !== '--all')) return null;
  return { dir: resolve(dir), all: rest.includes('--all'), maxSteps };
}

// The coverage table's rows, or null when there is none; without --all a missing or empty table is a layout error.
async function coverageRows(model, all) {
  const text = await readFile(join(model.modelDir, 'coverage.md'), 'utf8').catch(() => null);
  const rows = text === null ? null : parseCoverage(text);
  if (all) return rows?.rows ?? [];
  if (rows === null) throw new LayoutError(`${model.modelDir}/coverage.md is missing; run check-model-coverage.mjs --list and fill it in, or pass --all`);
  if (rows.problems.includes(NO_TABLE)) throw new LayoutError(`${model.modelDir}/${NO_TABLE}`);
  return rows.rows;
}

async function locateFeature(dir) {
  const model = await locate(dir);
  if (!model.featureDir) throw new LayoutError(`${dir}: model-walks needs a feature folder (<feature-dir>/model/), not a bare model folder`);
  return model;
}

function walksOf({ graph, views }, rows, { all, maxSteps }) {
  const caseRows = rows.filter(row => row.cases.length > 0);
  const targetKeys = new Set(all ? modelArrows({ edges: graph.edges, ...views }).map(arrowKey) : caseRows.map(arrowKey));
  const cases = new Map(caseRows.map(row => [arrowKey(row), row.cases.join(', ')]));
  const built = buildWalks({
    nodes: graph.nodes, edges: graph.edges, labelOf: views.featureState, stepOf: views.featureStep, targetKeys, maxSteps,
    arrowKeyOf: edge => {
      const arrow = arrowOf(edge, views);
      return arrow ? arrowKey(arrow) : null;
    },
  });
  return { built, targetKeys, caseOf: key => cases.get(key) ?? null };
}

async function writeWalks(featureDir, record, overLong) {
  await mkdir(join(featureDir, 'formal'), { recursive: true });
  await writeFile(join(featureDir, 'formal/walks.json'), `${JSON.stringify(record, null, 2)}\n`);
  await writeFile(join(featureDir, 'model/walks.md'), walksMarkdown(record, overLong));
}

async function run(options, work, startedAt) {
  const model = await locateFeature(options.dir);
  const rows = await coverageRows(model, options.all);
  const loaded = await loadModel(model, work);
  const { built, targetKeys, caseOf } = walksOf(loaded, rows, options);
  const record = walksRecord({
    at: new Date().toISOString(), module: model.spec.replace(/\.tla$/, ''), target: options.all ? 'all' : 'cases',
    maxSteps: options.maxSteps, graphStates: loaded.graph.nodes.size, nodes: loaded.graph.nodes, targetKeys, built, caseOf,
  });
  const summary = walksSummary(record, built, Date.now() - startedAt);
  await writeWalks(model.featureDir, record, summary.overLong);
  process.stdout.write(`${JSON.stringify(summary)}\n`);
  return summary.ok ? 0 : 1;
}

async function main(args) {
  const options = parseArgs(args);
  if (!options) {
    process.stderr.write(`${USAGE}\n`);
    return 2;
  }
  const startedAt = Date.now();
  const work = await mkdtemp(join(tmpdir(), 'model-walks-'));
  // Ctrl-C also stops TLC (same process group); the graph dump can be large, so remove it on the way out.
  process.once('SIGINT', () => { rmSync(work, { recursive: true, force: true }); process.exit(130); });
  try {
    return await run(options, work, startedAt);
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2))
    .then(code => { process.exitCode = code; })
    .catch(error => {
      process.stderr.write(`${error.message}\n`);
      process.exitCode = error instanceof LayoutError ? 2 : 3;
    });
}
