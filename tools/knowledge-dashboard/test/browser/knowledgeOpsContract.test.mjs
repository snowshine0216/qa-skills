import { readFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { describe, expect, test } from 'vitest'

const root = resolve(import.meta.dirname, '..', 'fixtures', 'knowledge-ops')
const readJson = async path => JSON.parse(await readFile(join(root, path), 'utf8'))

describe('knowledge operations design fixtures', () => {
  test('pin the accepted design identity and representative states', async () => {
    const fixture = await readJson('fixture.json')

    expect(fixture.design).toEqual({ contract: 'knowledge-ops-console', version: '2026-08-04-v1' })
    expect(fixture.inventory.filter(item => item.category === 'operator')).toHaveLength(7)
    expect(fixture.inventory.filter(item => item.category === 'system')).toHaveLength(2)
    expect(fixture.sync.items.map(item => item.status)).toEqual(['unchanged', 'changed', 'conflict', 'blocked'])
    expect(fixture.evaluation.suites.map(suite => suite.id)).toEqual(['retrieval-all', 'phase0', 'phase45'])
    expect(fixture.evaluation.suites.some(suite => suite.id === 'golden')).toBe(false)
    expect(fixture.evaluation.lifecycle).toMatchObject({
      governed: { suite: 'phase45', definition_digest: expect.stringMatching(/^sha256:[a-f0-9]{64}$/) },
      draft: { target_suite: 'phase45', enabled: false, application_state: 'not-enabled' },
      promotion: { status: 'approved', application_state: 'pending-apply' },
    })
    expect(fixture.evaluation.lifecycle.replays.map(run => run.definition_origin)).toEqual(['governed', 'draft'])
    expect(fixture.evaluation.lifecycle.replays.every(run => (
      run.status === 'completed'
      && typeof run.passed === 'boolean'
      && /^sha256:[a-f0-9]{64}$/.test(run.definition_digest)
    ))).toBe(true)
  })

  test('pins the focused artifact detail workflow and explicit capabilities', async () => {
    const fixture = await readJson('fixture.json')

    expect(fixture.artifact_detail).toEqual({
      tabs: ['Knowledge content', 'Lineage', 'Review & feedback'],
      initial_tab: 'content',
    })
    expect(fixture.artifact_detail.tabs).not.toContain('Summary')
    expect(fixture.inventory.every(item => item.feedback_allowed === true)).toBe(true)
    expect(fixture.inventory.filter(item => item.governable).map(item => item.artifact_id)).toEqual([
      'proposal:upload-recovery',
      'operational:sync-recovery',
      'golden:BCVE-6124',
    ])
  })

  test('pins Golden Plans as a separate backtest reference contract', async () => {
    const fixture = await readJson('fixture.json')

    expect(fixture.golden_plans).toMatchObject({
      comparison: { state: 'unavailable' },
      cases: [
        { case_id: 'BCVE-6124', status: 'candidate', source_kind: 'xmindmark' },
        { case_id: 'BCED-1804', status: 'approved', source_kind: 'xmindmark' },
      ],
      skips: [{ case_id: 'BCIN-8038', page_id: '6506250359', skip_reason: 'no-xmind-source' }],
    })
    expect(fixture.golden_plans.detail.components).toEqual([
      'case.json', 'source-manifest.json', 'source-hierarchy.json', 'coverage-obligations.json',
      'glossary-expansions.json', 'adjudication.json', 'reference-plan.md',
    ])
    expect(fixture.evaluation.suites.map(suite => suite.id)).not.toContain('golden')
  })

  test('pin exact all-source manifest evidence', async () => {
    const manifest = await readJson('knowledge/runs/sync-all-a193/manifest.json')

    expect(manifest.scope).toBe('all-configured-sources')
    expect(manifest.release_filter).toBeNull()
    expect(manifest.counts).toEqual({ discovered: 7, unchanged: 1, changed: 1, conflicts: 1, blocked: 1 })
    expect(manifest.blocked_items).toHaveLength(1)
    expect(manifest.bundle_digests).toHaveLength(2)
    expect(manifest.guards).toContain('no-auto-approve')
  })

  test('pin actual upload-security knowledge without evaluation scaffolding', async () => {
    const body = await readFile(join(root, 'knowledge', 'cross-functional', 'upload-security-recovery.md'), 'utf8')

    expect(body).toContain('## Pattern')
    expect(body).toContain('## Application')
    expect(body).toContain('## Acceptance')
    expect(body).not.toContain('Evaluation role')
    expect(body).not.toContain('Why here')
  })
})
