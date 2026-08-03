#!/usr/bin/env node

import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { applyFeedback } from '../corpus/feedback.mjs'

const values = new Map()
const args = process.argv.slice(3)
for (let index = 0; index < args.length; index += 2) values.set(args[index], args[index + 1])
if (args.includes('--help') || !values.get('--proposal') || !values.get('--event')) {
  console.log('Usage: run.sh apply-feedback --proposal <proposal.json> --event <feedback.json>')
  process.exit(args.includes('--help') ? 0 : 1)
}

try {
  const [proposal, event] = await Promise.all([
    readFile(resolve(values.get('--proposal')), 'utf8').then(JSON.parse),
    readFile(resolve(values.get('--event')), 'utf8').then(JSON.parse),
  ])
  const result = await applyFeedback({ knowledgeRoot: resolve(process.argv[2]), proposal, event })
  console.log(JSON.stringify(result, null, 2))
} catch (error) {
  console.error(`Error: ${error.message}`)
  process.exit(3)
}
