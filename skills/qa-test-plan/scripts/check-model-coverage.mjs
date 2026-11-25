// Checks a feature module on a registered base model (registry.json) against its coverage table:
// every base x feature arrow in the full TLC state graph must map to a plan case or a disposition. In a feature
// folder (<feature-dir>/model/) it also checks the Results table against <feature-dir>/formal/runs.jsonl (the
// latest check run's results each have a row; some able-to-fail run broke a feature rule) and writes
// <feature-dir>/formal/coverage.json (formal-coverage/v1). When model/ac-map.md exists, its problems join the list.
// I/O only; the logic lives in lib/model/ and lib/formal/, the graph and view loading in lib/model/graphIo.mjs.
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readPlan } from '../../../lib/qa-plans/readPlan.mjs';
import { buildCoverage } from './lib/formal/coverageRecord.mjs';
import { formalProblems, writeCoverageRecord } from './lib/formal/featureFormal.mjs';
import { parseResults } from './lib/formal/resultsTable.mjs';
import { arrowTable, coverageProblems, parseCoverage } from './lib/model/coverageTable.mjs';
import { readAcMap } from './lib/model/acMapIo.mjs';
import { arrowsOf, exists, LayoutError, locate } from './lib/model/graphIo.mjs';

const USAGE = 'Usage: node skills/qa-test-plan/scripts/check-model-coverage.mjs <feature-dir | model-dir> [--list]';

async function planCaseIds(featureDir) {
  if (!featureDir || !(await exists(join(featureDir, 'test-plan.md')))) return undefined;
  return (await readPlan(featureDir)).cases.map(({ id }) => id);
}

// Without a feature folder (a bare model folder, such as the B3 fixture) there is no runs.jsonl to check against.
// model/ac-map.md is optional; when it exists its problems (check-ac-map.mjs) join the list.
async function coverageReport(model, arrows) {
  const caseIds = await planCaseIds(model.featureDir);
  const acMap = await readAcMap(model, caseIds);
  const acs = acMap?.problems ?? [];
  const checked = { casesChecked: Boolean(caseIds), runsChecked: Boolean(model.featureDir), acMapChecked: Boolean(acMap) };
  const text = await readFile(join(model.modelDir, 'coverage.md'), 'utf8').catch(() => null);
  if (text === null) return { ...checked, rows: [], problems: ['model/coverage.md is missing; write it from --list', ...acs] };
  const { rows, problems } = parseCoverage(text);
  const results = parseResults(text);
  const runs = model.featureDir ? await formalProblems({ ...model, rows: results.rows, caseIds }) : [];
  return { ...checked, rows, problems: [...problems, ...coverageProblems({ arrows, rows, caseIds }), ...results.problems, ...runs, ...acs] };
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
    const { casesChecked, runsChecked, acMapChecked, rows, problems } = await coverageReport(model, graph.arrows);
    const exit = problems.length === 0 ? 0 : 1;
    await recordCoverage(model, graph, { rows, exit, startedAt });
    process.stdout.write(`${JSON.stringify({ ok: exit === 0, arrows: graph.arrows.length, casesChecked, runsChecked, acMapChecked, problems })}\n`);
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
