// A synthetic observed trace (formal-observed/v1) from a real TLC counterexample of a feature rule.
// Usage: node skills/qa-test-plan/scripts/trace-from-counterexample.mjs <feature-dir> <RULE> <out.jsonl>
//          [--const NAME=VALUE]...
// Writes <Feature>Witness.tla (the feature model with the observation ObsOf kept in a variable, since the pinned
// TLC has no ALIAS), runs TLC through references/models/run-trace.sh with INVARIANT <RULE>, and writes each state
// of the shortest break path as one observed line (action = the TLA+ action that led to it). Prints one JSON line:
// { rule, steps, output, out, wallMs }. Exit 0 written, 1 the rule holds (no counterexample), 2 usage, layout
// or no TLC verdict. I/O only; the logic lives in lib/formal/.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { serializeObserved } from './lib/formal/observedTrace.mjs';
import { parseWitnessArgs } from './lib/formal/traceCli.mjs';
import { layoutError, locateFeature, runModule } from './lib/formal/traceRun.mjs';
import { errorTraceObservations, traceVerdict } from './lib/formal/tlcTrace.mjs';
import { featureActionNames, witnessModule } from './lib/formal/witnessModule.mjs';

async function main(args) {
  const options = (() => { try { return parseWitnessArgs(args); } catch (error) { throw layoutError(error.message); } })();
  const model = await locateFeature(options.featureDir);
  const [featureText, baseText] = await Promise.all([readFile(model.spec, 'utf8'), readFile(model.baseFile, 'utf8')]);
  const module = witnessModule({ feature: model.feature, actions: featureActionNames(featureText, baseText) });
  const run = await runModule(model, module, {
    consts: options.consts, init: 'WitnessInit', next: 'WitnessNext', invariant: options.invariant, label: 'witness', workers: '1',
  });
  const verdict = traceVerdict(run.text, options.invariant);
  if (verdict.verdict === 'rejected') {
    process.stderr.write(`${options.invariant} holds: TLC found no counterexample (${run.out})\n`);
    return 1;
  }
  if (verdict.verdict === 'error') throw layoutError(`TLC gave no verdict (${verdict.reason}); see ${run.out}/tlc.out`);
  const lines = errorTraceObservations(run.text).map((state, i) => ({ i, t: null, action: state.action, obs: state.obs }));
  await mkdir(dirname(resolve(options.output)), { recursive: true });
  await writeFile(options.output, serializeObserved(lines));
  const summary = { rule: options.invariant, steps: lines.length, output: options.output, out: run.out, wallMs: run.wallMs };
  process.stdout.write(`${JSON.stringify(summary)}\n`);
  return 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).then(code => { process.exitCode = code; }, error => {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 2;
  });
}
