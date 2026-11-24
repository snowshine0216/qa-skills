// Checks a feature module on a registered base model (registry.json) against its coverage table:
// every base x feature arrow in the full TLC state graph must map to a plan case or a disposition. In a feature
// folder (<feature-dir>/model/) it also checks the Results table against <feature-dir>/formal/runs.jsonl (the
// latest check run's results each have a row; some able-to-fail run broke a feature rule) and writes
// <feature-dir>/formal/coverage.json (formal-coverage/v1). I/O only; the logic lives in lib/model/ and lib/formal/.
import { spawnSync } from 'node:child_process';
import { copyFile, mkdtemp, readdir, readFile, rm, stat } from 'node:fs/promises';
import { createReadStream, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { readPlan } from '../../../lib/qa-plans/readPlan.mjs';
import { buildCoverage } from './lib/formal/coverageRecord.mjs';
import { formalProblems, writeCoverageRecord } from './lib/formal/featureFormal.mjs';
import { parseResults } from './lib/formal/resultsTable.mjs';
import { arrowTable, coverageProblems, parseCoverage } from './lib/model/coverageTable.mjs';
import { parseStateLabel, readDotLine } from './lib/model/dotGraph.mjs';
import { modelFiles } from './lib/model/modelFiles.mjs';
import { baseActionNames, modelArrows } from './lib/model/modelArrows.mjs';
import { readRegistry, registryPath, surfaceDir } from './lib/registry/readRegistry.mjs';

const USAGE = 'Usage: node skills/qa-test-plan/scripts/check-model-coverage.mjs <feature-dir | model-dir> [--list]';
const TOOLS_DIR = fileURLToPath(new URL('../references/models/', import.meta.url));

class LayoutError extends Error {}

const exists = path => stat(path).then(() => true, () => false);

// A feature folder holds model/; a model folder is used as it is, and a folder named model belongs to the
// feature folder above it.
function featureDirOf(dir, modelDir) {
  if (modelDir !== dir) return dir;
  return basename(dir) === 'model' ? dirname(dir) : null;
}

async function locate(dir) {
  const modelDir = (await exists(join(dir, 'model'))) ? join(dir, 'model') : dir;
  const names = await readdir(modelDir).catch(() => { throw new LayoutError(`cannot read ${modelDir}`); });
  const files = await Promise.all(names.map(async name =>
    (name.endsWith('.tla') ? { name, text: await readFile(join(modelDir, name), 'utf8') } : { name })));
  const registry = await readRegistry().catch(error => { throw new LayoutError(error.message); });
  try {
    const found = modelFiles(files, registry);
    return { featureDir: featureDirOf(dir, modelDir), modelDir, ...found, baseDir: surfaceDir(registryPath(), found.surface) };
  } catch (error) {
    throw new LayoutError(`${modelDir}: ${error.message}`);
  }
}

function dumpGraph(model, work) {
  const out = join(work, 'graph');
  const result = spawnSync('bash', [join(TOOLS_DIR, 'dump-graph.sh'), join(model.modelDir, model.spec),
    join(model.modelDir, model.cfg), out], { encoding: 'utf8' });
  if (result.error) throw new Error(`cannot run dump-graph.sh: ${result.error.message}`);
  if (result.status !== 0) throw new Error((result.stderr ?? '').trim() || `dump-graph.sh exited ${result.status ?? result.signal}`);
  return join(out, 'graph.dot');
}

async function readGraph(dotFile) {
  const vars = new Map();
  const edges = [];
  const cache = new Map();
  for await (const line of createInterface({ input: createReadStream(dotFile), crlfDelay: Infinity })) {
    const item = readDotLine(line);
    if (item?.node) vars.set(item.node.id, parseStateLabel(item.node.label, cache));
    if (item?.edge) edges.push(item.edge);
  }
  return { vars, edges };
}

// The views are TypeScript; Node strips the types (22.18+). The feature view imports the base view (./view.ts
// on report-editor), so both are copied side by side.
async function loadViews(model, work) {
  const baseView = model.surface.view;
  await copyFile(join(model.baseDir, baseView), join(work, baseView));
  await copyFile(join(model.modelDir, model.view), join(work, model.view));
  const load = name => import(pathToFileURL(join(work, name)).href).catch(error => {
    throw new Error(`cannot load ${name} (${error.message}); the views need Node 22.18 or later`);
  });
  const [base, feature] = await Promise.all([load(baseView), load(model.view)]);
  return { base, feature };
}

async function arrowsOf(model, work) {
  const [graph, views, baseTla] = await Promise.all([
    readGraph(dumpGraph(model, work)), loadViews(model, work), readFile(join(model.baseDir, `${model.surface.module}.tla`), 'utf8'),
  ]);
  const baseActions = new Set(baseActionNames(baseTla));
  const arrows = modelArrows({
    edges: graph.edges,
    varsOf: id => graph.vars.get(id),
    featureState: views.feature.state,
    baseState: views.base.state,
    featureStep: views.feature.step,
    isBaseAction: action => baseActions.has(action),
  });
  return { arrows, graphStates: graph.vars.size };
}

async function planCaseIds(featureDir) {
  if (!featureDir || !(await exists(join(featureDir, 'test-plan.md')))) return undefined;
  return (await readPlan(featureDir)).cases.map(({ id }) => id);
}

// Without a feature folder (a bare model folder, such as the B3 fixture) there is no runs.jsonl to check against.
async function coverageReport(model, arrows) {
  const caseIds = await planCaseIds(model.featureDir);
  const checked = { casesChecked: Boolean(caseIds), runsChecked: Boolean(model.featureDir) };
  const text = await readFile(join(model.modelDir, 'coverage.md'), 'utf8').catch(() => null);
  if (text === null) return { ...checked, rows: [], problems: ['model/coverage.md is missing; write it from --list'] };
  const { rows, problems } = parseCoverage(text);
  const results = parseResults(text);
  const runs = model.featureDir ? await formalProblems({ ...model, rows: results.rows, caseIds }) : [];
  return { ...checked, rows, problems: [...problems, ...coverageProblems({ arrows, rows, caseIds }), ...results.problems, ...runs] };
}

async function recordCoverage(model, { arrows, graphStates }, { rows, exit, startedAt }) {
  if (!model.featureDir) return;
  const at = new Date();
  const record = buildCoverage({ at: at.toISOString(), wallMs: at - startedAt, graphStates, arrows, rows, exit });
  await writeCoverageRecord(model.featureDir, record);
}

async function main(args) {
  const [dir, ...flags] = args;
  if (!dir || flags.some(flag => flag !== '--list')) {
    process.stderr.write(`${USAGE}\n`);
    return 2;
  }
  const startedAt = new Date();
  const model = await locate(resolve(dir));
  const work = await mkdtemp(join(tmpdir(), 'model-coverage-'));
  // Ctrl-C also stops TLC (same process group); the graph dump can be large, so remove it on the way out.
  process.once('SIGINT', () => { rmSync(work, { recursive: true, force: true }); process.exit(130); });
  try {
    const graph = await arrowsOf(model, work);
    if (flags.includes('--list')) {
      process.stdout.write(arrowTable(graph.arrows));
      return 0;
    }
    const { casesChecked, runsChecked, rows, problems } = await coverageReport(model, graph.arrows);
    const exit = problems.length === 0 ? 0 : 1;
    await recordCoverage(model, graph, { rows, exit, startedAt });
    process.stdout.write(`${JSON.stringify({ ok: exit === 0, arrows: graph.arrows.length, casesChecked, runsChecked, problems })}\n`);
    return exit;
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
