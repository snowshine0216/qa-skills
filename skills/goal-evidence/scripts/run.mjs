#!/usr/bin/env node
import { runGoalEvidenceCli } from './lib/core/cli.mjs'
const result = await runGoalEvidenceCli(process.argv.slice(2))
process.stdout.write(JSON.stringify(result) + '\n')
process.exitCode = result.exitCode
