// Writes summary.json (formal-pbt-run/v1) for one Bombadil run, from its run.log and the human verdicts.
// Usage:
//   node skills/qa-test-plan/scripts/pbt-summary.mjs <run-dir> --surface <id> --target <name> [--feature-key <key>]
//     [--triage <property>=<real|noise|tool|lead|untriaged>]... [--user-visible <property>=<true|false>]...
//     [--replay <attempts>/<reproduced>] [--verdict <triage value>] [--out <dir>] [--dry-run]
//   node skills/qa-test-plan/scripts/pbt-summary.mjs --import-d6 [--d6-dir <dir>] [--dry-run]
// Counts are parsed from <run-dir>/run.log; triage, replay and the run's verdict are never guessed (untriaged and
// null without a flag). The summary goes to <main>/output/qa-formal/pbt/<UTC stamp>-<target>/ (a run folder already
// there keeps its own); only summary.json is written, never a trace or a login file. --import-d6 writes the four D6
// runs (lib/formal/d6Runs.mjs) as surface-level history. --dry-run prints the records and writes nothing.
// Exit 0 done, 2 usage or bad flags, 3 anything else. I/O only; the logic lives in lib/formal/.
import { mkdir, readFile, stat } from 'node:fs/promises';
import { realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { resolveMainRepoRoot } from '../../../lib/run-trace/paths.mjs';
import { D6_DIR, D6_RUNS, D6_SURFACE } from './lib/formal/d6Runs.mjs';
import { writeNoFollow } from './lib/formal/noFollowWrite.mjs';
import { parsePairs, parseReplay, summaryDir, unknownProperties } from './lib/formal/pbtCli.mjs';
import { parsePbtLog } from './lib/formal/pbtLog.mjs';
import { buildPbtRun, validatePbtRun } from './lib/formal/pbtRecord.mjs';
import { TRIAGE } from './lib/formal/schemas.mjs';

const USAGE = 'Usage: node skills/qa-test-plan/scripts/pbt-summary.mjs <run-dir> --surface <id> --target <name> [flags] | --import-d6 [--d6-dir <dir>] [--dry-run]';
const OPTIONS = {
  surface: { type: 'string' }, target: { type: 'string' }, 'feature-key': { type: 'string' },
  triage: { type: 'string', multiple: true }, 'user-visible': { type: 'string', multiple: true },
  replay: { type: 'string' }, verdict: { type: 'string' }, out: { type: 'string' },
  'dry-run': { type: 'boolean' }, 'import-d6': { type: 'boolean' }, 'd6-dir': { type: 'string' },
};

class UsageError extends Error {}

const real = path => { try { return realpathSync(path); } catch { return resolve(path); } };

async function readRun(runDir) {
  const path = join(runDir, 'run.log');
  const [text, info] = await Promise.all([readFile(path, 'utf8'), stat(path)])
    .catch(() => { throw new UsageError(`pbt-summary: cannot read ${path}`); });
  return parsePbtLog(text, { fileEndedAtMs: info.mtimeMs });
}

function verdictsOf(values) {
  const triage = parsePairs(values.triage, TRIAGE, '--triage');
  const userVisible = parsePairs(values['user-visible'], ['true', 'false'], '--user-visible', value => value === 'true');
  const { replay, problem } = parseReplay(values.replay);
  const verdict = values.verdict ?? 'untriaged';
  const problems = [...triage.problems, ...userVisible.problems, ...(problem ? [problem] : []),
    ...(TRIAGE.includes(verdict) ? [] : [`--verdict ${verdict}: the value must be one of ${TRIAGE.join(', ')}`])];
  if (problems.length > 0) throw new UsageError(problems.join('\n'));
  return { triage: triage.map, userVisible: userVisible.map, replay, verdict };
}

async function summarize({ runDir, surface, target, featureKey, verdicts, out, dryRun, mainRoot }) {
  const log = await readRun(runDir);
  const unknown = unknownProperties(verdicts, log.violations.map(v => v.property));
  if (unknown.length > 0) throw new UsageError(`${runDir}: ${unknown.join('; ')}`);
  const record = buildPbtRun({ surface, target, featureKey, log, ...verdicts, home: homedir() });
  const problems = validatePbtRun(record);
  if (problems.length > 0) throw new Error(`summary.json: ${problems.join('; ')}`);
  const dir = summaryDir({ mainRoot, runDir: real(runDir), out, startedAt: record.startedAt ?? record.endedAt, target: record.target });
  if (!dryRun) {
    await mkdir(dir, { recursive: true });
    writeNoFollow(join(dir, 'summary.json'), `${JSON.stringify(record, null, 2)}\n`);
  }
  process.stdout.write(`${JSON.stringify({ wrote: dryRun ? null : join(dir, 'summary.json'), record })}\n`);
}

async function importD6(values, mainRoot) {
  const d6Dir = values['d6-dir'] ?? join(mainRoot, D6_DIR);
  for (const run of D6_RUNS) {
    const { triage, userVisible, replay, verdict } = run;
    await summarize({ runDir: join(d6Dir, run.id), surface: D6_SURFACE, target: run.target, featureKey: null,
      verdicts: { triage, userVisible, replay, verdict }, dryRun: values['dry-run'], mainRoot });
  }
}

async function main(args) {
  const { values, positionals } = (() => {
    try { return parseArgs({ args, options: OPTIONS, allowPositionals: true, strict: true }); } catch (error) { throw new UsageError(error.message); }
  })();
  const mainRoot = real(resolveMainRepoRoot({ cwd: fileURLToPath(new URL('.', import.meta.url)) }));
  if (values['import-d6']) return importD6(values, mainRoot);
  if (positionals.length !== 1 || !values.surface || !values.target) throw new UsageError(USAGE);
  return summarize({ runDir: resolve(positionals[0]), surface: values.surface, target: values.target,
    featureKey: values['feature-key'] ?? null, verdicts: verdictsOf(values), out: values.out, dryRun: values['dry-run'], mainRoot });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch(error => {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = error instanceof UsageError ? 2 : 3;
  });
}
