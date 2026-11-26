// Trace validation (S2 spike): can the feature model show an observed run (formal-observed/v1)?
// Usage: node skills/qa-test-plan/scripts/check-trace.mjs <feature-dir> <observed.jsonl> [--const NAME=VALUE]...
//          [--no-bisect]
// Writes <Feature>Trace.tla, runs TLC through references/models/run-trace.sh (one model step or none per observed
// step) and prints one JSON line: { accepted, steps, acceptedPrefix, tlcDepth, wallMs, runs, out }. On a reject it
// bisects with shorter prefixes for the longest one the model can show (--no-bisect skips that). The full run's
// folder gets trace-check.json with the same summary. --const overrides a model bound (MaxVer, MaxUndo, ...) for
// traces longer than the checking cfg allows. TLC runs with every worker (TLC_WORKERS overrides it).
// Exit 0 accepted, 1 rejected, 2 usage, layout or no TLC verdict.
// I/O only; the logic lives in lib/formal/.
import { readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseObserved } from './lib/formal/observedTrace.mjs';
import { afterProbe, nextProbe, startSearch } from './lib/formal/prefixSearch.mjs';
import { checkSummary, parseCheckArgs } from './lib/formal/traceCli.mjs';
import { traceModule } from './lib/formal/traceModule.mjs';
import { layoutError, locateFeature, runModule } from './lib/formal/traceRun.mjs';
import { traceVerdict } from './lib/formal/tlcTrace.mjs';

async function checkLines(model, lines, consts, label) {
  const run = await runModule(model, traceModule({ feature: model.feature, lines }), { consts, label, workers: 'auto' });
  const verdict = traceVerdict(run.text);
  if (verdict.verdict === 'error') throw layoutError(`TLC gave no verdict (${verdict.reason}); see ${run.out}/tlc.out`);
  return { ...verdict, out: run.out };
}

async function bisect(state, probe, runs) {
  const k = nextProbe(state);
  if (k === null) return { lo: state.lo, runs };
  const result = await probe(k);
  return bisect(afterProbe(state, k, result.verdict === 'accepted'), probe, runs + 1);
}

async function readObserved(path) {
  const text = await readFile(path, 'utf8').catch(() => { throw layoutError(`cannot read ${path}`); });
  const { lines, problems } = parseObserved(text);
  if (problems.length > 0) throw layoutError(`${path}: ${problems.join('; ')}`);
  return lines;
}

async function main(args) {
  const options = (() => { try { return parseCheckArgs(args); } catch (error) { throw layoutError(error.message); } })();
  const model = await locateFeature(options.featureDir);
  const lines = await readObserved(options.observed);
  const started = Date.now();
  const full = await checkLines(model, lines, options.consts, 'trace');
  const probe = k => checkLines(model, lines.slice(0, k), options.consts, `trace-p${k}`);
  const searched = full.verdict === 'rejected' && options.bisect ? await bisect(startSearch(lines.length), probe, 1) : null;
  const summary = {
    ...checkSummary({ steps: lines.length, full, acceptedPrefix: searched?.lo ?? null, wallMs: Date.now() - started, runs: searched?.runs ?? 1 }),
    out: full.out,
  };
  await writeFile(join(full.out, 'trace-check.json'), `${JSON.stringify({ ...summary, observed: resolve(options.observed) }, null, 2)}\n`);
  process.stdout.write(`${JSON.stringify(summary)}\n`);
  return summary.accepted ? 0 : 1;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).then(code => { process.exitCode = code; }, error => {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 2;
  });
}
