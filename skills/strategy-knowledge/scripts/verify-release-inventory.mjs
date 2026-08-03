#!/usr/bin/env node

import { readFile } from 'node:fs/promises'
import { resolve, join } from 'node:path'
import { atomicWriteJson } from './lib/confluence-sync/writeCoordinator.mjs'
import { verifyReleaseInventory } from './lib/corpus/releaseInventory.mjs'
import { parseInventoryArgs } from './lib/corpus/inventoryCli.mjs'

let options
try {
  options = parseInventoryArgs(process.argv.slice(2))
} catch (error) {
  console.error(`Error: ${error.message}`)
  process.exit(1)
}
if (!options.release || options.help) {
  console.log('Usage: verify-release-inventory.mjs --release <YY.MM> [--knowledge <dir>] [--evidence <json>]')
  process.exit(options.help ? 0 : 1)
}
const knowledgeRoot = resolve(options.knowledge)
const inventory = JSON.parse(await readFile(join(knowledgeRoot, 'inventory', 'releases', `${options.release}.json`), 'utf8'))
const result = { release: options.release, ...verifyReleaseInventory(inventory) }
if (options.evidence) await atomicWriteJson(resolve(options.evidence), result)
console.log(JSON.stringify(result, null, 2))
process.exit(result.valid ? 0 : 3)
