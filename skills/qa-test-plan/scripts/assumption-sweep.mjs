// Sweeps a feature module's assumption switches (report-editor README, "Assumption switches"): for each combination
// of answers it runs TLC, one run at a time, until every rule has been checked over the whole state space, and
// writes the decision table <feature-dir>/model/decisions.md and <feature-dir>/formal/decisions.json
// (formal-decisions/v1), then prints a one-line JSON summary. The TLC runs land under the primary checkout's
// output/qa-test-plan/models/<module>/<UTC stamp>-sweep/. Exit 0 when the sweep ran, 2 on a usage or layout error
// (including more combinations than --max-runs), 3 when TLC crashed or gave no verdict.
// --briefing runs no TLC: it reads formal/decisions.json and prints, per question, the rows to paste under that
// question in briefing.md (it edits no file).
// I/O only; the logic lives in lib/model/ (switches, sweepCfg, sweepLoop, decisions, decisionsMarkdown).
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveMainRepoRoot } from '../../../lib/run-trace/paths.mjs';
import { cfgInvariants } from './lib/formal/baseRules.mjs';
import { recordPath } from './lib/formal/scrub.mjs';
import { decisionsRecord, decisionsSummary } from './lib/model/decisions.mjs';
import { decisionsBriefing } from './lib/model/decisionsBriefing.mjs';
import { decisionsMarkdown } from './lib/model/decisionsMarkdown.mjs';
import { LayoutError, locate } from './lib/model/graphIo.mjs';
import { combinations, switchDefaults } from './lib/model/sweepCfg.mjs';
import { TlcError, runCombination } from './lib/model/sweepRun.mjs';
import { parseSwitches } from './lib/model/switches.mjs';

const USAGE = 'Usage: node skills/qa-test-plan/scripts/assumption-sweep.mjs <feature-dir> [--only Q4,Q5] [--max-runs 16] | <feature-dir> --briefing';
const DEFAULT_MAX_RUNS = 16;
class UsageError extends Error {}

// { dir, only, maxRuns } or { dir, briefing: true }; throws UsageError.
function parseArgs([dir, ...flags]) {
  if (!dir || dir.startsWith('--')) throw new UsageError(USAGE);
  if (flags.includes('--briefing')) {
    if (flags.length > 1) throw new UsageError(USAGE);
    return { dir: resolve(dir), briefing: true };
  }
  const options = { dir: resolve(dir), only: null, maxRuns: DEFAULT_MAX_RUNS };
  return flags.reduce((acc, flag, k) => {
    if (k % 2 === 1) return acc;
    const value = flags[k + 1];
    if (flag === '--only' && value && !value.startsWith('--')) return { ...acc, only: value.split(',').map(id => id.trim()) };
    if (flag === '--max-runs' && /^[1-9]\d*$/.test(value ?? '')) return { ...acc, maxRuns: Number(value) };
    throw new UsageError(USAGE);
  }, options);
}

function checkSelection(switches, defaults, options) {
  const ids = switches.map(s => s.id);
  const unknown = (options.only ?? []).filter(id => !ids.includes(id));
  if (unknown.length) throw new UsageError(`--only names ${unknown.join(', ')}, not a switch of this module (${ids.join(', ')})`);
  const combos = combinations(switches, defaults, options.only);
  if (combos.length > options.maxRuns) {
    throw new UsageError(`${combos.length} combinations exceed --max-runs ${options.maxRuns}; pass --only with fewer switches (${ids.join(', ')}) or raise --max-runs`);
  }
  return combos;
}

// The feature module, its cfg and switches, the base rules, and the combinations to run.
async function plan(options) {
  const model = await locate(options.dir);
  if (!model.featureDir) throw new LayoutError(`${options.dir}: assumption-sweep needs a feature folder (<feature-dir>/model/)`);
  const spec = join(model.modelDir, model.spec);
  const cfg = readFileSync(join(model.modelDir, model.cfg), 'utf8');
  const parsed = parseSwitches(readFileSync(spec, 'utf8'));
  if (parsed.problems.length) throw new LayoutError(`${model.spec}: ${parsed.problems.join('; ')}`);
  if (!parsed.switches.length) throw new LayoutError(`${model.spec} declares no SWITCH (see the report-editor README, "Assumption switches")`);
  const { defaults, problems } = switchDefaults(parsed.switches, cfg);
  if (problems.length) throw new LayoutError(`${model.cfg}: ${problems.join('; ')}`);
  const baseCfg = readFileSync(join(model.baseDir, `${model.surface.module}.cfg`), 'utf8');
  return { model, spec, cfg, switches: parsed.switches, defaults, baseRules: cfgInvariants(baseCfg),
    combos: checkSelection(parsed.switches, defaults, options) };
}

function sweepFolder(root, module) {
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
  const dir = join(root, 'output/qa-test-plan/models', module, `${stamp}-sweep`);
  mkdirSync(dir, { recursive: true });
  return dir;
}

const answersText = (switches, assignment) => switches.map(s => `${s.id}=${assignment[s.name] ? 'TRUE' : 'FALSE'}`).join(' ');

function sweep(p, sweepDir) {
  return p.combos.map((assignment, i) => {
    const state = runCombination({ spec: p.spec, cfg: p.cfg, assignment, sweepDir, k: i + 1 });
    process.stderr.write(`assumption-sweep: ${i + 1}/${p.combos.length} ${answersText(p.switches, assignment)}: `
      + `${state.tlcRuns} TLC runs, ${state.breaks.length} rules broken${state.deadlock === null ? '' : ', deadlock'}\n`);
    return state;
  });
}

function writeDecisions(featureDir, record) {
  const files = [join(featureDir, 'model/decisions.md'), join(featureDir, 'formal/decisions.json')];
  mkdirSync(join(featureDir, 'formal'), { recursive: true });
  writeFileSync(files[0], decisionsMarkdown(record));
  writeFileSync(files[1], `${JSON.stringify(record, null, 2)}\n`);
  return files;
}

async function printBriefing(options) {
  const model = await locate(options.dir);
  if (!model.featureDir) throw new LayoutError(`${options.dir}: --briefing needs a feature folder (<feature-dir>/model/)`);
  const path = join(model.featureDir, 'formal/decisions.json');
  const text = (() => { try { return readFileSync(path, 'utf8'); } catch { return null; } })();
  if (text === null) throw new LayoutError(`${path} is missing; run the sweep first`);
  process.stdout.write(decisionsBriefing(JSON.parse(text)));
  return 0;
}

async function run(options, startedAt) {
  if (options.briefing) return printBriefing(options);
  const p = await plan(options);
  const module = p.model.spec.replace(/\.tla$/, '');
  const root = resolveMainRepoRoot({ cwd: fileURLToPath(new URL('.', import.meta.url)) });
  const sweepDir = sweepFolder(root, module);
  process.stderr.write(`assumption-sweep: ${p.combos.length} combinations, TLC runs in ${sweepDir}\n`);
  const record = decisionsRecord({
    at: new Date().toISOString(), module, cfg: p.model.cfg, switches: p.switches, defaults: p.defaults, only: options.only,
    invariants: cfgInvariants(p.cfg), baseRules: p.baseRules, sweepDir: recordPath(sweepDir, root), results: sweep(p, sweepDir),
  });
  const files = writeDecisions(p.model.featureDir, record);
  process.stdout.write(`${JSON.stringify(decisionsSummary(record, { wallMs: Date.now() - startedAt, files }))}\n`);
  return 0;
}

const exitOf = error => (error instanceof UsageError || error instanceof LayoutError ? 2 : 3);

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const startedAt = Date.now();
  Promise.resolve()
    .then(() => run(parseArgs(process.argv.slice(2)), startedAt))
    .then(code => { process.exitCode = code; })
    .catch(error => {
      process.stderr.write(`assumption-sweep: ${error.message}\n`);
      process.exitCode = exitOf(error);
    });
}
