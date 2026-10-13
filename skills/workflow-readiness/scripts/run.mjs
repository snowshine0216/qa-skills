#!/usr/bin/env node
import { runReadinessCli } from './lib/core/cli.mjs'
const result = await runReadinessCli(process.argv.slice(2))
process.stdout.write(JSON.stringify(result) + '\n')
process.exitCode = result.exitCode
