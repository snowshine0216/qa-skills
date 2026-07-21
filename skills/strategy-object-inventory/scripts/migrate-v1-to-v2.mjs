#!/usr/bin/env node
// One-purpose CLI: migrate a v1 monolithic environments/<env-id>/inventory.json into
// the v2 sharded store under environments/<env-id>/inventory/. Deterministic and
// idempotent via initializeInventory — deliberately has no --force option.
import { execSync } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { initializeInventory } from './lib/inventoryRepository.mjs'
import { isMainModule } from '../../../lib/isMainModule.mjs'

export function parseMigrationArgs(argv) {
  const flags = {}
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]
    if (arg === '--env-id' || arg === '--source') flags[arg.slice(2)] = argv[index += 1]
    else throw new Error(`unknown argument: ${arg}`)
  }
  return flags
}

export async function migrateMain(argv, env = process.env) {
  const flags = parseMigrationArgs(argv)
  if (!flags['env-id']) return { code: 2, message: 'Usage: migrate-v1-to-v2.mjs --env-id <env-id> [--source <path>]' }
  const repoRoot = env.QA_SKILLS_REPO_ROOT ?? execSync('git rev-parse --show-toplevel', { encoding: 'utf8' }).trim()
  const source = resolve(repoRoot, flags.source ?? `environments/${flags['env-id']}/inventory.json`)
  const desired = JSON.parse(await readFile(source, 'utf8'))
  const result = await initializeInventory(repoRoot, flags['env-id'], desired)
  return { code: 0, message: result.created ? 'created v2 inventory' : 'v2 inventory already identical' }
}

if (isMainModule(import.meta.url)) {
  migrateMain(process.argv.slice(2))
    .then(({ code, message }) => {
      (code === 0 ? process.stdout : process.stderr).write(`${message}\n`)
      process.exit(code)
    })
    .catch((err) => {
      process.stderr.write(`${err.message}\n`)
      process.exit(1)
    })
}
