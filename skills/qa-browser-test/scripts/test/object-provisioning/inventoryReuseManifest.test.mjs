import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { recordVerb } from '../../../../strategy-object-inventory/scripts/lib/verbs.mjs'
import { resolveAndWriteInventoryReuse } from '../../lib/object-provisioning/inventoryReuseManifest.mjs'

const envInfo = { envs: { library: { urls: { default: 'https://tec-l-9.example/MicroStrategyLibrary' } } } }

describe('inventory reuse manifest', () => {
  let repoRoot
  let runDir
  beforeEach(() => {
    repoRoot = mkdtempSync(join(tmpdir(), 'qbt-inventory-reuse-'))
    runDir = join(repoRoot, 'run')
    mkdirSync(join(runDir, 'context'), { recursive: true })
  })
  afterEach(() => rmSync(repoRoot, { recursive: true, force: true }))

  it('manifests a valid store and deterministic feature/capability evidence', async () => {
    await recordVerb({
      repoRoot, envId: 'tec-l-9', scannedAt: '2026-08-02T00:00:00Z',
      object: {
        name: 'Reusable Dashboard', object_type: 'dashboard', object_id: 'abc',
        folder_path: 'Shared Reports/BCIN-8194', feature_tags: ['BCIN-8194'],
        capabilities: ['subscription-source'], source: 'scanned',
      },
    })
    const resolved = await resolveAndWriteInventoryReuse({
      issueKey: 'BCIN-8194', planText: '## Pre-Requisites\nReusable Dashboard', envInfo, repoRoot, runDir,
    })
    expect(resolved.status).toBe('valid')
    expect(resolved.selected).toEqual([])
    expect(resolved.candidates).toEqual(expect.arrayContaining([expect.objectContaining({
      name: 'Reusable Dashboard', reuse_eligible: true, capability_evidence: ['subscription-source'],
    })]))
    const persisted = JSON.parse(readFileSync(join(runDir, 'context', 'inventory_reuse_manifest.json'), 'utf8'))
    expect(persisted.store_path).toBe(join(repoRoot, 'environments', 'tec-l-9', 'inventory'))
    expect(persisted.metadata_sha256).toMatch(/^[a-f0-9]{64}$/)
  })

  it('continues with creation only when the store is absent', async () => {
    const resolved = await resolveAndWriteInventoryReuse({
      issueKey: 'BCIN-8194', planText: '', envInfo, repoRoot, runDir,
    })
    expect(resolved).toMatchObject({ status: 'absent', fallback: 'create_required_objects' })
  })

  it('never persists credential fields from inventory users', async () => {
    await recordVerb({
      repoRoot, envId: 'tec-l-9', scannedAt: '2026-08-02T00:00:00Z',
      object: {
        name: 'lane-user', username: 'lane-user', password: 'inventory-secret',
        object_type: 'user', object_id: 'user-id', feature_tags: ['BCIN-8194'],
        capabilities: ['login'], source: 'scanned',
      },
    })
    await resolveAndWriteInventoryReuse({
      issueKey: 'BCIN-8194', planText: '', envInfo, repoRoot, runDir,
    })
    const persisted = readFileSync(join(runDir, 'context', 'inventory_reuse_manifest.json'), 'utf8')
    expect(persisted).not.toContain('inventory-secret')
    expect(persisted).not.toContain('"password"')
  })

  it('fails loudly when a present store is invalid', async () => {
    const inventoryDir = join(repoRoot, 'environments', 'tec-l-9', 'inventory')
    mkdirSync(inventoryDir, { recursive: true })
    writeFileSync(join(inventoryDir, 'metadata.json'), '{broken', 'utf8')
    await expect(resolveAndWriteInventoryReuse({
      issueKey: 'BCIN-8194', planText: '', envInfo, repoRoot, runDir,
    })).rejects.toThrow(/inventory/i)
  })
})
