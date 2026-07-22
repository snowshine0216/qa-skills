import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pickEnvUrl, resolveInventoryMatches } from '../../lib/object-provisioning/inventoryQuery.mjs'
import { recordVerb } from '../../../../strategy-object-inventory/scripts/lib/verbs.mjs'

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

describe('resolveInventoryMatches — env-wide reuse search (not only feature-tagged)', () => {
  let repoRoot
  beforeEach(() => { repoRoot = mkdtempSync(join(tmpdir(), 'qbt-inv-wide-')) })
  afterEach(() => { rmSync(repoRoot, { recursive: true, force: true }) })

  const AT = '2026-06-22T00:00:00Z'
  const envInfo = envWith('bi_web', 'https://tec-l-9.example.com/MicroStrategy')
  const seed = (object) => recordVerb({ repoRoot, envId: 'tec-l-9', scannedAt: AT, object })

  it('surfaces a non-feature-tagged object whose name matches a plan fixture, skipping unrelated ones', async () => {
    await seed({ name: 'BXU-Blank Report', object_type: 'report', folder_path: 'Shared Reports/02_Users/bxu', source: 'scanned', feature_tags: [] })
    await seed({ name: 'Totally Unrelated Widget', object_type: 'document', folder_path: 'Shared Reports/Misc', source: 'scanned', feature_tags: [] })
    const planText = '## Pre-Requisites\n\n### Test Reports\n| Fixture | Shape |\n| --- | --- |\n| Blank Report | empty |\n'
    const matches = await resolveInventoryMatches({ issueKey: 'BCED-9999', planText, envInfo, repoRoot })
    const names = matches.map((m) => m.name)
    expect(names).toContain('BXU-Blank Report')
    expect(names).not.toContain('Totally Unrelated Widget')
  })

  it('still surfaces feature-tagged objects for the issue under test', async () => {
    await seed({ name: 'QA-Feat', object_type: 'dashboard', folder_path: 'Shared Reports/BCED-9999', source: 'created', feature_tags: ['BCED-9999'] })
    const matches = await resolveInventoryMatches({ issueKey: 'BCED-9999', planText: '## Pre-Requisites\n', envInfo, repoRoot })
    expect(matches.map((m) => m.name)).toContain('QA-Feat')
  })
})
