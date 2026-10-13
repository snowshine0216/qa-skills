#!/usr/bin/env node
import { runRiskProgressCli } from './lib/manual/cli.mjs'
const result = await runRiskProgressCli(process.argv.slice(2))
console.log(JSON.stringify(result))
process.exitCode = result.exitCode
