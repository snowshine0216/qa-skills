#!/usr/bin/env node

import { resolve } from 'node:path'
import { runXMindRepair } from '../confluence-sync/xmindRepairCommand.mjs'

const values = new Map()
const args = process.argv.slice(3)
for (let index = 0; index < args.length; index += 2) values.set(args[index], args[index + 1])
if (args.includes('--help') || !values.get('--artifact') || !values.get('--file') || !values.get('--approved-by')) {
  console.log('Usage: run.sh repair-xmind --artifact <artifact-id> --file <absolute-xmind> --approved-by <owner>')
  process.exit(args.includes('--help') ? 0 : 1)
}

try {
  const result = await runXMindRepair({
    mirrorRoot: resolve(values.get('--mirror') ?? 'knowledge/sources/cqt-feature-qa'),
    artifactId: values.get('--artifact'),
    replacementPath: values.get('--file'),
    approvedBy: values.get('--approved-by'),
  })
  console.log(JSON.stringify(result, null, 2))
  process.exit(result.status === 'repaired' ? 0 : 3)
} catch (error) {
  console.error(`Error: ${error.message}`)
  process.exit(3)
}
