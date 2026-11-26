#!/usr/bin/env node
// CLI: node skills/qa-test-run/scripts/stage.mjs --run-dir <runDir> --stage owner-wait --open|--close
// The run's stage-trace entry point (SPEC-plan-run-metrics M3): the shared lib/run-trace/cli/stage.mjs,
// limited to the qa-test-run stages (lib/stages.mjs). Open owner-wait at each owner stop, close it when
// the owner answers. Best effort: exit 2 with one JSON line on stderr.
import { pathToFileURL } from 'node:url';
import { main as stageMain } from '../../../lib/run-trace/cli/stage.mjs';
import { QA_TEST_RUN_STAGES } from './lib/stages.mjs';

export const main = (argv, deps = {}) => stageMain(argv, { ...deps, stages: QA_TEST_RUN_STAGES });

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const result = main(process.argv.slice(2));
  if (result.stdout) process.stdout.write(`${result.stdout}\n`);
  if (result.stderr) process.stderr.write(`${result.stderr}\n`);
  process.exitCode = result.code;
}
