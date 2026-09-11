#!/usr/bin/env node
import { execSync } from 'node:child_process'
import { emptyInventory } from './lib/inventoryStore.mjs'
import { updateInventory } from './lib/inventoryRepository.mjs'
import { curateInventory } from './lib/inventoryCurate.mjs'
import { isMainModule } from '../../../lib/isMainModule.mjs'

const ENV_ID = 'tec-l-1183620'

// One-shot locked rewrite. Re-apply replaces the 26 named BCIN-9446 rows and
// keeps any other object in that folder.
export async function applyInventoryCurate(repoRoot) {
  return updateInventory(
    repoRoot,
    ENV_ID,
    emptyInventory({ id: ENV_ID }),
    (inventory) => curateInventory(inventory),
  )
}

if (isMainModule(import.meta.url)) {
  const repoRoot = process.env.QA_SKILLS_REPO_ROOT
    ?? execSync('git rev-parse --show-toplevel', { encoding: 'utf8' }).trim()
  applyInventoryCurate(repoRoot)
    .then((inventory) => {
      process.stdout.write(`${inventory.objects.length}\n`)
      process.exit(0)
    })
    .catch((err) => {
      process.stderr.write(`${err.message}\n`)
      process.exit(1)
    })
}
