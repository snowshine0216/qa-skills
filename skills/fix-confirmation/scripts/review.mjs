#!/usr/bin/env node
import { runReviewCli } from './lib/domains/review/cli.mjs'

const result = await runReviewCli(process.argv.slice(2))
console.log(JSON.stringify(result))
process.exitCode = result.exitCode
