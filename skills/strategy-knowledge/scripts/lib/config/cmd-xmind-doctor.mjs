#!/usr/bin/env node

import { resolve } from 'node:path'
import { runXMindDoctor } from '../confluence-sync/xmindDoctorCommand.mjs'

const values = new Map()
const args = process.argv.slice(3)
for (let index = 0; index < args.length; index += 2) values.set(args[index], args[index + 1])
if (args.includes('--help') || !values.get('--artifact')) {
  console.log('Usage: run.sh xmind-doctor --artifact <artifact-id> [--output <json>] [--markdown <md>]')
  process.exit(args.includes('--help') ? 0 : 1)
}

try {
  const result = await runXMindDoctor({
    mirrorRoot: resolve(values.get('--mirror') ?? 'knowledge/sources/cqt-feature-qa'),
    artifactId: values.get('--artifact'),
    outputPath: values.get('--output') ? resolve(values.get('--output')) : undefined,
    markdownPath: values.get('--markdown') ? resolve(values.get('--markdown')) : undefined,
  })
  console.log(JSON.stringify(result, null, 2))
  process.exit(result.release_gate_impact ? 3 : 0)
} catch (error) {
  console.error(`Error: ${error.message}`)
  process.exit(3)
}
