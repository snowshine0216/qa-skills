#!/usr/bin/env node
import { isMainModule } from '../../../lib/isMainModule.mjs'
import { runContainmentCli } from './lib/domains/containment/cli.mjs'

if (isMainModule(import.meta.url)) {
  const result = await runContainmentCli(process.argv.slice(2))
  process.stdout.write(JSON.stringify(result) + '\n')
  process.exitCode = result.exitCode
}
