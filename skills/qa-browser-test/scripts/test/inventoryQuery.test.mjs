import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pickEnvUrl, resolveInventoryMatches } from '../lib/inventoryQuery.mjs'
import { recordVerb } from '../../../strategy-object-inventory/scripts/lib/verbs.mjs'

const envWith = (role, url) => ({ envs: { [role]: { urls: { default: url } } } })

describe('pickEnvUrl', () => {
  it('returns the first URL, preferring bi_web over library', () => {
    expect(pickEnvUrl({ envs: {
      library: { urls: { default: 'https://lib.example.com/x' } },
      bi_web: { urls: { default: 'https://bi.example.com/y' } },
    } })).toBe('https://bi.example.com/y')
  })

  it('falls back to library when bi_web has no urls', () => {
    expect(pickEnvUrl(envWith('library', 'https://lib.example.com/x'))).toBe('https://lib.example.com/x')
  })

  it('returns null when no envs / no urls', () => {
    expect(pickEnvUrl(null)).toBeNull()
    expect(pickEnvUrl({})).toBeNull()
    expect(pickEnvUrl({ envs: { bi_web: { urls: {} } } })).toBeNull()
  })
})

describe('resolveInventoryMatches (best-effort read)', () => {
  let repoRoot
  beforeEach(() => { repoRoot = mkdtempSync(join(tmpdir(), 'qbt-inv-read-')) })
  afterEach(() => { rmSync(repoRoot, { recursive: true, force: true }) })

  const AT = '2026-06-22T00:00:00Z'
  // env URL host label "tec-l-9" -> env-id; seed an object tagged BCED-4819 in that env file.
  const seedObject = async () => recordVerb({
    repoRoot, envId: 'tec-l-9', scannedAt: AT,
    object: { name: 'QA-Existing', object_type: 'dashboard', folder_path: 'Shared Reports/BCED-4819', source: 'created' },
  })

  it('returns objects tagged with the feature/issueKey from the resolved env file', async () => {
    await seedObject()
    const matches = await resolveInventoryMatches({
      issueKey: 'BCED-4819',
      envInfo: envWith('bi_web', 'https://tec-l-9.example.com/MicroStrategy'),
      repoRoot,
    })
    expect(matches.map((m) => m.name)).toContain('QA-Existing')
  })

  it('returns [] when there is no env URL', async () => {
    const matches = await resolveInventoryMatches({ issueKey: 'BCED-4819', envInfo: {}, repoRoot })
    expect(matches).toEqual([])
  })

  it('returns [] when issueKey is missing', async () => {
    await seedObject()
    const matches = await resolveInventoryMatches({
      issueKey: '', envInfo: envWith('bi_web', 'https://tec-l-9.example.com/x'), repoRoot,
    })
    expect(matches).toEqual([])
  })

  it('degrades to [] when the inventory file does not exist (no throw)', async () => {
    const matches = await resolveInventoryMatches({
      issueKey: 'BCED-4819', envInfo: envWith('bi_web', 'https://no-such-env.example.com/x'), repoRoot,
    })
    expect(matches).toEqual([])
  })
})
