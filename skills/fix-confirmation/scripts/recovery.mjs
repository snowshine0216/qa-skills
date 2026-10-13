#!/usr/bin/env node
import { runRecoveryCli } from './lib/domains/recovery/cli.mjs'

const result = await runRecoveryCli(process.argv.slice(2))
console.log(JSON.stringify(result))
process.exitCode = result.exitCode
