#!/usr/bin/env node
import { pathToFileURL } from 'node:url'
import { runResourcesCli } from './lib/domains/resources/cli.mjs'

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const result = await runResourcesCli(process.argv.slice(2))
  process.stdout.write(JSON.stringify(result) + '\n')
  process.exitCode = result.exitCode
}
