#!/usr/bin/env node
import { runExecutionFindingCli } from './lib/execution-findings/cli.mjs'
try {
  console.log(JSON.stringify(await runExecutionFindingCli(process.argv.slice(2))))
} catch (error) {
  console.error(error.code === 'EXECUTION_FINDINGS_CAPTURE_PAUSED'
    ? 'EXECUTION_FINDINGS_CAPTURE_PAUSED: affected executor must pause; repair storage and retry its preserved observation.'
    : 'EXECUTION_FINDINGS_CAPTURE_REJECTED: invalid arguments, payload, run identity or confined reference. Correct the payload and retry before continuing.')
  process.exitCode = 3
}
