// Real end-to-end guard: the committed v2 shard store for tec-l-1183620 must be an exact
// migration of the committed v1 monolithic inventory.json (still present pending a later
// archive task). This never mocks the store — it reads both real committed files directly.
import { describe, it, expect } from 'vitest'
import { execSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { readInventory } from '../lib/inventoryRepository.mjs'
import { emptyInventory } from '../lib/inventoryStore.mjs'
import { queryCore } from '../lib/queryCore.mjs'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = execSync(`git -C "${SCRIPT_DIR}" rev-parse --show-toplevel`, { encoding: 'utf8' }).trim()
const ENV_ID = 'tec-l-1183620'

describe('real inventory regression (tec-l-1183620)', () => {
  it('preserves aggregate and limited queries exactly', async () => {
    const v1 = JSON.parse(readFileSync(join(REPO_ROOT, 'environments', ENV_ID, 'inventory.json'), 'utf8'))
    const v2 = await readInventory(REPO_ROOT, ENV_ID, emptyInventory({ id: ENV_ID }))
    expect(v2).toEqual(v1)
    for (const feature of ['BCIN-8324', 'BCIN-8337', 'BCED-4945']) {
      expect(queryCore(v2, { feature, limit: 30 })).toEqual(queryCore(v1, { feature, limit: 30 }))
    }
  })
})
