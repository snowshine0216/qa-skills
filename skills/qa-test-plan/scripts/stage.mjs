#!/usr/bin/env node
// CLI: node skills/qa-test-plan/scripts/stage.mjs --run-dir <feature-dir> --stage <name> --open|--close|--fail|--skip
//      [--minutes <n>]
// The plan's stage-trace entry point (SPEC-plan-stage-trace): the shared lib/run-trace/cli/stage.mjs,
// limited to the qa-test-plan steps (lib/stages.mjs). Best effort: exit 2 with one JSON line on stderr.
import { pathToFileURL } from 'node:url';
import { main as stageMain } from '../../../lib/run-trace/cli/stage.mjs';
import { QA_TEST_PLAN_STAGES } from './lib/stages.mjs';

export const main = (argv, deps = {}) => stageMain(argv, { ...deps, stages: QA_TEST_PLAN_STAGES });

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const result = main(process.argv.slice(2));
  if (result.stdout) process.stdout.write(`${result.stdout}\n`);
  if (result.stderr) process.stderr.write(`${result.stderr}\n`);
  process.exitCode = result.code;
}
