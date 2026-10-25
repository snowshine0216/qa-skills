import { realpathSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, expect, test } from 'vitest'
import { runQaProgressCli } from '../../lib/core/cli.mjs'
import { createEvidenceStore } from '../../../../../lib/q4-workflow/evidence/store.mjs'
import { snapshot, tempTree, writeRun } from '../../../../../lib/qa-plans/run-reader/tests/fixtures.mjs'

const spaces = []
afterEach(() => spaces.splice(0).forEach(space => space.dispose()))
const NOW = '2026-10-25T10:00:00+08:00'
const SOURCES = [{ sourceId: 'qa-plans' }, { sourceId: 'ai-verify-blocked' }]

function workspace({ malformed, truncated }) {
  const space = tempTree()
  spaces.push(space)
  const plans = join(space.root, 'plans')
  writeRun(plans, { name: 'good' })
  if (malformed) writeRun(plans, { name: 'password=synthetic-mixed-placeholder', start: 'invalid date' })
  const input = join(space.root, 'input.json')
  writeFileSync(input, JSON.stringify({ now: NOW, periodStart: '2026-10-01T00:00:00+08:00',
    actor: 'qa-progress-collector', principal: 'fixture-package-reader', sources: SOURCES }))
  const sourcePackage = join(space.root, 'source.json')
  writeFileSync(sourcePackage, JSON.stringify({ schema: 'qa-progress-source-package/v1', search: [{
    jql: 'labels = ai-verify-blocked ORDER BY created ASC', pages: [{ token: null, response: { issues: [{
      id: '72001', key: 'RTT-201', fields: { labels: ['ai-verify-blocked'], comment: { startAt: 0,
        total: truncated ? 3 : 1, comments: [{ body: 'ai-verify: blocked env-down — login 502' }] } },
    }] } }],
  }] }))
  const store = join(realpathSync(space.root), 'store')
  return { plans, store, collect: () => runQaProgressCli(['collect', '--input', input,
    '--fixture-root', store, '--source-package', sourcePackage],
  { env: { QA_PLANS_ROOT: plans }, localConfig: () => ({}) }) }
}

test.each([
  ['valid QA and verification', false, false],
  ['malformed QA and complete verification', true, false],
  ['complete QA and truncated verification', false, true],
  ['malformed QA and truncated verification', true, true],
])('one public collect preserves %s independently', async (_, malformed, truncated) => {
  const space = workspace({ malformed, truncated })
  const before = snapshot(space.plans)
  const result = await space.collect()
  expect(snapshot(space.plans)).toEqual(before)
  expect(result, JSON.stringify(result)).toMatchObject({ exitCode: 0, disposition: malformed || truncated ? 'partial' : 'complete',
    effects: { externalWrites: 0 } })
  expect(result.saved).toHaveLength(4)
  expect(result.saved.every(saved => saved.readback)).toBe(true)
  const [qa, verify] = result.inventories
  expect(qa).toMatchObject({ sourceId: 'qa-plans', status: malformed ? 'partial' : 'complete', currentMatches: 1,
    members: [{ key: 'BCIN-1/good', inProgress: false, summary: { tc: { total: 13, pass: 9 } } }] })
  expect(verify).toMatchObject({ sourceId: 'ai-verify-blocked', status: truncated ? 'partial' : 'complete',
    currentMatches: 1, members: [{ issueId: '72001', key: 'RTT-201', outcome: 'blocked',
      code: truncated ? 'unknown' : 'env-down', reasonComment: truncated ? 'truncated' : 'ok' }] })
  expect(qa.gaps.map(gap => gap.code)).toEqual(malformed ? ['run-malformed', 'last-successful-retained'] : [])
  expect(verify.gaps.map(gap => gap.code)).toEqual(truncated ? ['comments-truncated', 'last-successful-retained'] : [])
  if (malformed) expect(qa.gaps[0].sourcePath).toMatch(/^sha256:[0-9a-f]{64}$/)
  expect(JSON.stringify(result)).not.toContain('synthetic-mixed-placeholder')
  const store = createEvidenceStore({ fixtureRoot: space.store, collection: 'progress' })
  for (const inventory of [qa, verify]) {
    const stored = await store.read(inventory.inventoryId)
    expect(stored.snapshot).toMatchObject({ status: inventory.status, members: inventory.members, gaps: inventory.gaps })
    const receipt = await store.read(stored.snapshot.receipt.id)
    expect(receipt.snapshot.history).toEqual({ status: 'not-required', issues: [] })
  }
  const saved = snapshot(space.store)
  const replay = await space.collect()
  expect(replay).toMatchObject({ exitCode: 0, disposition: result.disposition, gaps: result.gaps })
  expect(snapshot(space.store)).toEqual(saved)
})
