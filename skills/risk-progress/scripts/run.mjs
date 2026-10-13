#!/usr/bin/env node
import { runRiskProgressCli } from './lib/manual/cli.mjs'
const args = process.argv.slice(2)
const result = args[0] === 'checkin' ? await (await import('./lib/checkins/cli.mjs')).runCheckinCli(args.slice(1)) :
  await runRiskProgressCli(args)
console.log(JSON.stringify(result))
process.exitCode = result.exitCode
