// `explore.mjs metrics <exploreDir> [--dry-run]` (I/O edge; logic in lib/metrics/): writes the run's
// qa-task-metrics/v1 explore_run record to <exploreDir>/metrics/. <exploreDir> must be
// <main-root>/output/qa-test-explore/<KEY or env>/<runId>/; a relative path resolves against the main root.
// Exit 2 with one {"error"} line on stderr for bad arguments or a bad folder. Otherwise exit 0: {"written": path}
// (or {"dryRun": true, "record": ...}, writing nothing) on stdout and {"warning"} lines on stderr. A metrics write
// never blocks a run.
import { realpathSync, statSync } from 'node:fs';
import { isAbsolute, join, relative, sep } from 'node:path';
import { parseArgs } from 'node:util';
import { resolveMainRepoRoot } from '../../../../lib/run-trace/paths.mjs';
import { projectsDirOf } from '../../../../lib/run-trace/usage/sessionFiles.mjs';
import { writeExploreRunMetrics } from '../lib/metrics/writeIo.mjs';

const USAGE = 'usage: node skills/qa-test-explore/scripts/explore.mjs metrics <exploreDir> [--dry-run]';

const refuse = error => ({ code: 2, stdout: '', stderr: JSON.stringify({ error }) });

function parse(argv) {
  try {
    const { values, positionals } = parseArgs({ args: argv, options: { 'dry-run': { type: 'boolean' } }, allowPositionals: true, strict: true });
    return positionals.length === 1 ? { dir: positionals[0], dryRun: values['dry-run'] === true } : { error: USAGE };
  } catch (err) {
    return { error: `${err.message}; ${USAGE}` };
  }
}

function realDirOrNull(path) {
  try {
    return statSync(path).isDirectory() ? realpathSync(path) : null;
  } catch {
    return null;
  }
}

/** realDir, realMainRoot → whether it is <mainRoot>/output/qa-test-explore/<x>/<runId>. Pure. */
export function isExploreDir(realDir, mainRoot) {
  const parts = relative(join(mainRoot, 'output', 'qa-test-explore'), realDir).split(sep);
  return parts.length === 2 && parts.every(p => p !== '' && p !== '..');
}

/** dir (absolute, or relative to the main root), env → { exploreDir } (real path) or { error }. Also used by loops/cli.mjs. */
export function locate(dir, env) {
  try {
    const mainRoot = realpathSync(resolveMainRepoRoot({ env }));
    const real = realDirOrNull(isAbsolute(dir) ? dir : join(mainRoot, dir));
    if (!real) return { error: `explore folder is not a directory: ${dir}` };
    return isExploreDir(real, mainRoot) ? { exploreDir: real }
      : { error: `explore folder must be <main-root>/output/qa-test-explore/<KEY or env>/<runId>/ (main root ${mainRoot})` };
  } catch (err) {
    return { error: err.message };
  }
}

function render(result) {
  if (result.warning) return { code: 0, stdout: '', stderr: JSON.stringify({ warning: result.warning }) };
  const stderr = result.warnings.map(warning => JSON.stringify({ warning })).join('\n');
  const stdout = result.dryRun ? JSON.stringify({ dryRun: true, record: result.record }) : JSON.stringify({ written: result.written });
  return { code: 0, stdout, stderr };
}

/** argv (after `metrics`) → { code, stdout, stderr }. */
export async function metricsVerb(argv, { env = process.env, now = () => new Date() } = {}) {
  const args = parse(argv);
  if (args.error) return refuse(args.error);
  const location = locate(args.dir, env);
  if (location.error) return refuse(location.error);
  return render(await writeExploreRunMetrics({ exploreDir: location.exploreDir, dryRun: args.dryRun, now: now(), projectsDir: projectsDirOf(env) }));
}

/** explore.mjs entry: prints the verb's output and returns its exit code. */
export async function metricsCommand(argv) {
  const result = await metricsVerb(argv.slice(1));
  if (result.stdout) process.stdout.write(`${result.stdout}\n`);
  if (result.stderr) process.stderr.write(`${result.stderr}\n`);
  return result.code;
}
