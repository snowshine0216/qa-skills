#!/usr/bin/env node
// CLI: node skills/qa-test-plan/scripts/stage.mjs --run-dir <feature-dir> --stage <name> --open|--close|--fail|--skip
//      [--minutes <n>] [--decision <d>]   (--decision with --stage owner-review only)
// The plan's stage-trace entry point (SPEC-plan-stage-trace): the shared lib/run-trace/cli/stage.mjs,
// limited to the qa-test-plan steps (lib/stages.mjs). Best effort: exit 2 with one JSON line on stderr.
// After an owner-review --close with --minutes it also appends one plan-review entry to the effort log
// (round r<k>, lib/reviewEffort.mjs); a failure there is one {"warning"} line on stderr and still exit 0.
import { parseArgs } from 'node:util';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { main as stageMain } from '../../../lib/run-trace/cli/stage.mjs';
import { readTraceFile } from '../../../lib/run-trace/reportIo.mjs';
import { buildEffortEntry } from '../../../lib/task-metrics/effort.mjs';
import { appendEffort } from '../../../lib/task-metrics/effortIo.mjs';
import { QA_TEST_PLAN_STAGES } from './lib/stages.mjs';
import { reviewEffortArgs } from './lib/reviewEffort.mjs';

const REVIEW_STAGE = 'owner-review';
const PEEK = Object.freeze({
  'run-dir': { type: 'string' }, stage: { type: 'string' }, minutes: { type: 'string' },
  decision: { type: 'string' }, close: { type: 'boolean' },
});

// Lenient read of the few flags the wrapper acts on; the shared CLI does the strict validation.
const peek = (argv) => {
  try {
    return parseArgs({ args: argv, options: PEEK, strict: false, allowPositionals: true }).values;
  } catch {
    return {};
  }
};

const failure = (error) => ({ code: 2, stdout: '', stderr: JSON.stringify({ error }) });
const warned = (result, warning) => ({ ...result, stderr: JSON.stringify({ warning }) });

const recordReviewEffort = (values, deps) => {
  const runDir = resolve(deps.cwd ?? process.cwd(), values['run-dir']);
  const args = reviewEffortArgs({
    records: readTraceFile(runDir).records, minutes: Number(values.minutes), at: deps.now ?? new Date().toISOString(),
  });
  const { entry, errors } = buildEffortEntry(args);
  if (!entry) throw new Error(`effort entry refused: ${errors.join('; ')}`);
  (deps.appendEffort ?? appendEffort)(runDir, entry);
};

const isReviewEffort = (values) => values.stage === REVIEW_STAGE && values.close === true && values.minutes !== undefined;

export const main = (argv, deps = {}) => {
  const values = peek(argv);
  if (values.decision !== undefined && values.stage !== REVIEW_STAGE) return failure(`--decision goes with --stage ${REVIEW_STAGE} only`);
  const result = stageMain(argv, { ...deps, stages: QA_TEST_PLAN_STAGES });
  if (result.code !== 0 || !isReviewEffort(values)) return result;
  try {
    recordReviewEffort(values, deps);
    return result;
  } catch (err) {
    return warned(result, `could not record the review effort: ${err.message}`);
  }
};

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const result = main(process.argv.slice(2));
  if (result.stdout) process.stdout.write(`${result.stdout}\n`);
  if (result.stderr) process.stderr.write(`${result.stderr}\n`);
  process.exitCode = result.code;
}
