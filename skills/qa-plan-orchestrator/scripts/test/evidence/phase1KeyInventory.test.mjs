import { afterEach, describe, expect, it } from 'vitest'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { preparePhase1KeyInventory } from '../../lib/evidence/phase1KeyInventory.mjs'

const tempDirs = []
const runDir = () => {
  const dir = mkdtempSync(join(tmpdir(), 'phase1-key-inventory-'))
  tempDirs.push(dir)
  return dir
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

describe('preparePhase1KeyInventory', () => {
  it('persists the feature tree plus explicit and supporting keys before fan-out', async () => {
    const dir = runDir()
    const inventory = await preparePhase1KeyInventory({
      featureId: 'BCIN-8194',
      runDir: dir,
      task: {
        raw_user_request_text: 'Review BCDA-10608 and https://x.atlassian.net/browse/BCIN-9107',
        supporting_issue_keys: ['BCDS-3814'],
      },
      fetchTree: async ({ extraKeys }) => ({
        members: [
          { key: 'BCIN-8194', type: 'Feature', created: '2026-07-01T00:00:00Z' },
          { key: 'BCIN-7815', type: 'Story', created: '2026-07-02T00:00:00Z' },
          ...extraKeys.map((key) => ({ key, type: 'Story', created: '2026-07-03T00:00:00Z' })),
        ],
        failures: [],
      }),
    })

    expect(inventory.status).toBe('ok')
    expect(inventory.retained_keys).toEqual([
      'BCIN-8194', 'BCIN-7815', 'BCDA-10608', 'BCIN-9107', 'BCDS-3814',
    ])
    expect(inventory.rows.find(({ key }) => key === 'BCDA-10608').provenance).toContain('explicit_request')
    expect(inventory.rows.find(({ key }) => key === 'BCDS-3814').provenance).toContain('supporting_issue')
    expect(JSON.parse(readFileSync(join(dir, 'context', 'phase1_key_inventory_BCIN-8194.json'), 'utf8'))).toEqual(inventory)
  })

  it('records a gap and keeps seed keys when a normal run cannot resolve Jira', async () => {
    const inventory = await preparePhase1KeyInventory({
      featureId: 'BCIN-8194', runDir: runDir(),
      task: { raw_user_request_text: 'Jira BCIN-9107' },
      fetchTree: async () => ({ members: [], failures: [{ scope: 'search', reason: 'offline' }] }),
    })

    expect(inventory.status).toBe('degraded')
    expect(inventory.retained_keys).toEqual(['BCIN-8194', 'BCIN-9107'])
    expect(inventory.gaps).toEqual(['offline'])
  })

  it('persists the failed inventory and rejects a backtest dispatch when Jira cannot resolve', async () => {
    const dir = runDir()
    await expect(preparePhase1KeyInventory({
      featureId: 'BCIN-8194', runDir: dir,
      task: { backtest: { as_of: '2026-07-19', exclude_defects: false } },
      fetchTree: async () => ({ members: [], failures: [{ scope: 'search', reason: 'offline' }] }),
    })).rejects.toThrow('PHASE_1_KEY_INVENTORY_FAILED')

    const persisted = JSON.parse(readFileSync(join(dir, 'context', 'phase1_key_inventory_BCIN-8194.json'), 'utf8'))
    expect(persisted.status).toBe('failed')
    expect(persisted.gaps).toEqual(['offline'])
  })

  it('classifies post-cutoff members into the excluded list with provenance', async () => {
    const inventory = await preparePhase1KeyInventory({
      featureId: 'BCIN-8194', runDir: runDir(),
      task: { backtest: { as_of: '2026-07-19', exclude_defects: false } },
      fetchTree: async () => ({
        members: [
          { key: 'BCIN-8194', type: 'Feature', created: '2026-07-01T00:00:00Z' },
          { key: 'BCIN-9107', type: 'Story', created: '2026-07-15T00:00:00Z' },
          { key: 'BCIN-9168', type: 'Defect', created: '2026-07-21T00:00:00Z' },
        ],
        evidenceRows: [
          { evidence_id: 'comment-pre', observed_at: '2026-07-18T00:00:00Z', provenance: { source: 'jira_comment' } },
          { evidence_id: 'comment-post', observed_at: '2026-07-22T00:00:00Z', provenance: { source: 'jira_comment' } },
        ],
        failures: [],
      }),
    })

    expect(inventory.retained_keys).toEqual(['BCIN-8194', 'BCIN-9107'])
    expect(inventory.excluded_keys).toEqual(['BCIN-9168'])
    expect(inventory.evidence_rows.map(({ evidence_id }) => evidence_id)).toEqual(['comment-pre'])
    expect(inventory.quarantined_evidence_rows).toEqual([
      expect.objectContaining({ evidence_id: 'comment-post', quarantine_reason: 'observed_after_cutoff' }),
    ])
    expect(inventory.rows.find(({ key }) => key === 'BCIN-9168')).toMatchObject({
      excluded: true,
      provenance: ['jira_tree'],
      reason: 'created 2026-07-21, after the 2026-07-19 cutoff',
    })
  })

  it('stamps operator_extra provenance onto task.operator_extra_keys and retains them', async () => {
    const inventory = await preparePhase1KeyInventory({
      featureId: 'BCIN-9016',
      runDir: runDir(),
      task: {
        operator_extra_keys: ['bcin-9707'],
        supporting_issue_keys: ['BCDS-3814'],
      },
      fetchTree: async ({ extraKeys }) => ({
        members: [
          { key: 'BCIN-9016', type: 'Feature', created: '2026-07-01T00:00:00Z' },
          ...extraKeys.map((key) => ({ key, type: 'Story', created: '2026-07-03T00:00:00Z' })),
        ],
        failures: [],
      }),
    })

    expect(inventory.retained_keys).toEqual(['BCIN-9016', 'BCDS-3814', 'BCIN-9707'])
    expect(inventory.rows.find(({ key }) => key === 'BCIN-9707').provenance).toContain('operator_extra')
    expect(inventory.rows.find(({ key }) => key === 'BCIN-9707').provenance).not.toContain('supporting_issue')
    expect(inventory.rows.find(({ key }) => key === 'BCDS-3814').provenance).toContain('supporting_issue')
    expect(inventory.rows.find(({ key }) => key === 'BCDS-3814').provenance).not.toContain('operator_extra')
  })

  it('keeps an extra key when fetchTree omits it (Jira 404) without a tree-omission gap', async () => {
    const inventory = await preparePhase1KeyInventory({
      featureId: 'BCIN-9016',
      runDir: runDir(),
      task: { operator_extra_keys: ['BCIN-9707'] },
      fetchTree: async () => ({
        members: [{ key: 'BCIN-9016', type: 'Feature', created: '2026-07-01T00:00:00Z' }],
        failures: [],
      }),
    })

    expect(inventory.status).toBe('ok')
    expect(inventory.retained_keys).toContain('BCIN-9707')
    expect(inventory.gaps.join('; ')).not.toMatch(/jira tree omitted requested keys:.*BCIN-9707/)
  })

  it('backtest --as-of excludes a post-cutoff tree member but retains an extra key', async () => {
    const inventory = await preparePhase1KeyInventory({
      featureId: 'BCIN-9016',
      runDir: runDir(),
      task: {
        operator_extra_keys: ['BCIN-9707'],
        backtest: { as_of: '2026-07-19', exclude_defects: false },
      },
      fetchTree: async () => ({
        members: [
          { key: 'BCIN-9016', type: 'Feature', created: '2026-07-01T00:00:00Z' },
          { key: 'BCIN-9168', type: 'Story', created: '2026-07-21T00:00:00Z' },
        ],
        failures: [],
      }),
    })

    expect(inventory.retained_keys).toEqual(['BCIN-9016', 'BCIN-9707'])
    expect(inventory.excluded_keys).toEqual(['BCIN-9168'])
    expect(inventory.gaps.join('; ')).not.toMatch(/creation date unresolved: BCIN-9707/)
    expect(inventory.status).not.toBe('failed')
  })

  it('retains a post-cutoff extra key that has no created date and is defect-typed', async () => {
    const inventory = await preparePhase1KeyInventory({
      featureId: 'BCIN-9016',
      runDir: runDir(),
      task: {
        operator_extra_keys: ['BCIN-9707'],
        backtest: { as_of: '2026-07-19', exclude_defects: true },
      },
      fetchTree: async () => ({
        members: [
          { key: 'BCIN-9016', type: 'Feature', created: '2026-07-01T00:00:00Z' },
          { key: 'BCIN-9168', type: 'Defect', created: '2026-07-21T00:00:00Z' },
          { key: 'BCIN-9707', type: 'Defect', created: '2026-07-21T00:00:00Z' },
        ],
        failures: [],
      }),
    })

    expect(inventory.retained_keys).toContain('BCIN-9707')
    expect(inventory.excluded_keys).toContain('BCIN-9168')
    expect(inventory.gaps.join('; ')).not.toMatch(/creation date unresolved: BCIN-9707/)
    expect(inventory.rows.find(({ key }) => key === 'BCIN-9707')).toMatchObject({
      excluded: false,
      type: 'Defect',
      provenance: expect.arrayContaining(['operator_extra', 'jira_tree']),
    })
  })

  it('exclude-defects drops a tree Defect but retains an extra Defect key', async () => {
    const inventory = await preparePhase1KeyInventory({
      featureId: 'BCIN-9016',
      runDir: runDir(),
      task: {
        operator_extra_keys: ['BCIN-9707'],
        backtest: { as_of: '2026-07-19', exclude_defects: true },
      },
      fetchTree: async () => ({
        members: [
          { key: 'BCIN-9016', type: 'Feature', created: '2026-07-01T00:00:00Z' },
          { key: 'BCIN-9168', type: 'Defect', created: 'unresolved-created' },
          { key: 'BCIN-9707', type: 'Defect', created: 'unresolved-created' },
        ],
        failures: [],
      }),
    })

    expect(inventory.retained_keys).toEqual(['BCIN-9016', 'BCIN-9707'])
    expect(inventory.excluded_keys).toEqual(['BCIN-9168'])
    expect(inventory.rows.find(({ key }) => key === 'BCIN-9168').reason).toMatch(/exclude-defects/)
  })

  it('refuses a frozen-bound task that already carries operator extra keys', async () => {
    await expect(preparePhase1KeyInventory({
      featureId: 'BCIN-9016',
      runDir: runDir(),
      task: {
        operator_extra_keys: ['BCIN-9707'],
        frozen_evidence: { manifest_path: '/lock.json', manifest_digest: 'a'.repeat(64), lane: 'cutoff_clean', trial: 1 },
      },
      fetchTree: async () => ({ members: [], failures: [] }),
    })).rejects.toThrow(/frozen/i)
  })
})
