import { describe, it, expect, afterEach } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { resolveEnvId, resolveInventoryMatches } from '../lib/objectsManifestEmitter.mjs'
import { initializeInventory } from '../../../strategy-object-inventory/scripts/lib/inventoryRepository.mjs'

// A repo-root fixture with a committed v2 shard store at environments/<env-id>/inventory/,
// mirroring the real store layout. resolveInventoryMatches must read it directly (no browser, no network).
async function makeRepoWithInventory(envId, objects) {
  const root = mkdtempSync(join(tmpdir(), 'objmanifest-env-'))
  await initializeInventory(root, envId, { env: { id: envId }, scan_roots: [], last_scanned_at: null, objects })
  return root
}

const obj = (over) => ({
  name: 'x', object_type: 'report', folder_path: 'Shared Reports', object_id: 'G', feature_tags: [], ...over,
})

let root
afterEach(() => { if (root) { rmSync(root, { recursive: true, force: true }); root = undefined } })

describe('resolveEnvId', () => {
  it('prefers an explicit QA_ENV_ID', () => {
    expect(resolveEnvId({ QA_ENV_ID: 'tec-l-1183620' })).toBe('tec-l-1183620')
  })

  it('falls back to the env URL host label', () => {
    expect(resolveEnvId({ QA_BI_DEFAULT_URL: 'https://tec-l-1183620.labs.microstrategy.com/MicroStrategy' }))
      .toBe('tec-l-1183620')
    expect(resolveEnvId({ QA_LIBRARY_DEFAULT_URL: 'https://abc.example.com/MicroStrategyLibrary' }))
      .toBe('abc')
  })

  it('returns null when no environment is given', () => {
    expect(resolveEnvId({})).toBeNull()
    expect(resolveEnvId({ QA_ENV_ID: '   ' })).toBeNull()
  })
})

describe('resolveInventoryMatches — searches environments/<env-id> when an environment is given', () => {
  it('returns [] when no environment is given (degrades to fresh emit)', async () => {
    root = await makeRepoWithInventory('test-env', [obj({ name: 'Anything' })])
    const out = await resolveInventoryMatches({ featureId: 'BCED-9999', planText: '', env: {}, repoRoot: root })
    expect(out).toEqual([])
  })

  it('surfaces feature-tagged objects for the feature under test', async () => {
    root = await makeRepoWithInventory('test-env', [
      obj({ name: 'QA-BCED9999-Report', folder_path: 'Shared Reports/BCED-9999', feature_tags: ['BCED-9999'] }),
      obj({ name: 'Unrelated', folder_path: 'Shared Reports/Other', feature_tags: ['X-1'] }),
    ])
    const out = await resolveInventoryMatches({
      featureId: 'BCED-9999', planText: '## Pre-Requisites\n', env: { QA_ENV_ID: 'test-env' }, repoRoot: root,
    })
    expect(out.map((o) => o.name)).toContain('QA-BCED9999-Report')
  })

  it('surfaces ANY reusable existing object matching the plan keywords, not only feature-tagged ones', async () => {
    root = await makeRepoWithInventory('test-env', [
      obj({ name: 'BXU-Blank Report', folder_path: 'Shared Reports/02_Users/bxu', feature_tags: [] }),
      obj({ name: 'Totally Unrelated Widget', folder_path: 'Shared Reports/Misc', feature_tags: [] }),
    ])
    const planText = '## Pre-Requisites\n\n### Test Reports\n| Fixture | Shape |\n| --- | --- |\n| Blank Report | empty |\n'
    const out = await resolveInventoryMatches({
      featureId: 'BCED-9999', planText, env: { QA_ENV_ID: 'test-env' }, repoRoot: root,
    })
    const names = out.map((o) => o.name)
    expect(names).toContain('BXU-Blank Report')
    expect(names).not.toContain('Totally Unrelated Widget')
  })

  it('returns [] (never throws) when the environment has no inventory store', async () => {
    root = mkdtempSync(join(tmpdir(), 'objmanifest-noenv-'))
    const out = await resolveInventoryMatches({
      featureId: 'BCED-9999', planText: '', env: { QA_ENV_ID: 'missing-env' }, repoRoot: root,
    })
    expect(out).toEqual([])
  })
})
