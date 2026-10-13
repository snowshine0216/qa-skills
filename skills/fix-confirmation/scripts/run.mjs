#!/usr/bin/env node
import { pathToFileURL } from 'node:url'
import { runCli } from './lib/domains/confirmation/cli.mjs'

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2)
  const result = args[0] === 'library' ?
    await (await import('./lib/domains/library/cli.mjs')).runLibraryCli(args.slice(1)) : await runCli(args)
  process.stdout.write(JSON.stringify(result) + '\n')
  process.exitCode = result.exitCode
}
