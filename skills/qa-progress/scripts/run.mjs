#!/usr/bin/env node
import { runQaProgressCli } from './lib/core/cli.mjs'
const result = await runQaProgressCli(process.argv.slice(2))
process.stdout.write(JSON.stringify(result) + '\n')
process.exitCode = result.exitCode
