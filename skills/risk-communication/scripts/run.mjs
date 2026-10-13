#!/usr/bin/env node
import { pathToFileURL } from 'node:url'
import { runCommunicationCli } from './lib/communication/cli.mjs'

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const result = await runCommunicationCli(process.argv.slice(2))
  process.stdout.write(JSON.stringify(result)+'\n')
  process.exitCode = result.exitCode
}
