import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, test } from 'vitest'
import { runQaProgressCli } from '../../lib/core/cli.mjs'
import { createEvidenceStore } from '../../../../../lib/q4-workflow/evidence/store.mjs'
import { snapshot, tempTree, writeRun } from '../../../../../lib/qa-plans/run-reader/tests/fixtures.mjs'

const cleanups = []
afterEach(() => cleanups.splice(0).forEach(cleanup => cleanup()))
const SOURCES = [{ sourceId: 'qa-plans' }]
const REQUEST = { now: '2026-10-24T18:00:00+08:00', periodStart: '2026-10-01T00:00:00+08:00', actor: 'qa-progress-collector',
  principal: 'local-qa-plans-reader', sources: SOURCES }

function space() {
  const root = mkdtempSync(join(realpathSync(tmpdir()), 'qa-progress-plans-'))
  cleanups.push(() => rmSync(root, { recursive: true, force: true }))
  const input = join(root, 'input.json')
  writeFileSync(input, JSON.stringify(REQUEST))
  const collect = (env, localConfig = () => ({})) =>
    runQaProgressCli(['collect', '--input', input, '--fixture-root', join(root, 'store')], { env, localConfig })
  return { collect, input, store: join(root, 'store') }
}

function plansTree() {
  const tree = tempTree()
  cleanups.push(tree.dispose)
  return tree.root
}

test('the qa-plans source reads the period runs from QA_PLANS_ROOT, lists a malformed run as a gap and never writes', async () => {
  const root = plansTree()
  writeRun(root, { name: 'in-period', start: '2026-10-05 09:00' })
  writeRun(root, { name: 'running', start: '2026-10-06 09:00', state: '**running (TC-03)**' })
  writeRun(root, { name: 'last-month', start: '2026-09-30 23:00' })
  writeRun(root, { name: 'broken', text: 'Run: malformed\n' })
  const before = snapshot(root)
  const result = await space().collect({ QA_PLANS_ROOT: root })
  expect(snapshot(root)).toEqual(before)
  expect(result).toMatchObject({ exitCode: 0, disposition: 'partial', effects: { externalWrites: 0 } })
  const inventory = result.inventories.find(item => item.sourceId === 'qa-plans')
  expect(inventory.members.map(member => [member.key, member.inProgress])).toEqual([['BCIN-1/in-period', false], ['BCIN-1/running', true]])
  expect(inventory.members[0].summary).toMatchObject({ tc: { pass: 9, fail: 2, blocked: 1, notRun: 1, total: 13 },
    trueFails: [{ id: 'DC-1', verdict: 'real', jira: 'BCIN-9' }], blocked: [{ kind: 'setup', cases: 'TC-11' }] })
  expect(result.gaps).toContainEqual(expect.objectContaining({ sourceId: 'qa-plans', code: 'run-malformed',
    sourcePath: 'BCIN-1/runs/broken/test-results.md' }))
})

test('a malformed run with an unsafe diagnostic is listed safely beside the good run and persists a partial inventory', async () => {
  const root = plansTree()
  writeRun(root, { name: 'good' })
  writeRun(root, { name: 'broken', start: 'password=synthetic-review-placeholder' })
  const before = snapshot(root)
  const working = space()
  const result = await runQaProgressCli(['collect', '--input', working.input, '--fixture-root', working.store], {
    env: { QA_PLANS_ROOT: root }, localConfig: () => ({}),
  })
  expect(snapshot(root)).toEqual(before)
  expect(result).toMatchObject({ exitCode: 0, disposition: 'partial', effects: { externalWrites: 0 } })
  const inventory = result.inventories.find(item => item.sourceId === 'qa-plans')
  expect(inventory.members.map(member => member.key)).toEqual(['BCIN-1/good'])
  expect(inventory.gaps).toContainEqual(expect.objectContaining({ code: 'run-malformed',
    sourcePath: 'BCIN-1/runs/broken/test-results.md', error: 'Skipped run diagnostic omitted because it contains unsafe content.' }))
  expect(JSON.stringify(result)).not.toContain('synthetic-review-placeholder')
  const stored = await createEvidenceStore({ fixtureRoot: working.store }).read(inventory.inventoryId)
  expect(stored.snapshot).toMatchObject({ status: 'partial', members: [{ key: 'BCIN-1/good' }],
    gaps: expect.arrayContaining([expect.objectContaining({ code: 'run-malformed',
      error: 'Skipped run diagnostic omitted because it contains unsafe content.' })]) })
  expect(JSON.stringify(stored.snapshot)).not.toContain('synthetic-review-placeholder')
})

test('a clean tree makes the qa-plans source complete; QA_PLANS_ROOT may come from local config', async () => {
  const root = plansTree()
  writeRun(root, { name: 'in-period', start: '2026-10-05 09:00' })
  const result = await space().collect({}, () => ({ QA_PLANS_ROOT: root }))
  expect(result).toMatchObject({ exitCode: 0, disposition: 'complete' })
})

test('a missing QA_PLANS_ROOT makes the source failed, not a crash', async () => {
  const unset = await space().collect({})
  expect(unset).toMatchObject({ exitCode: 3, disposition: 'failed' })
  expect(unset.gaps).toContainEqual(expect.objectContaining({ sourceId: 'qa-plans', code: 'source-unconfigured' }))
  const absent = await space().collect({ QA_PLANS_ROOT: '/nonexistent/qa-plans-root' })
  expect(absent).toMatchObject({ exitCode: 3, disposition: 'failed' })
  expect(absent.gaps).toContainEqual(expect.objectContaining({ sourceId: 'qa-plans', code: 'search-failed' }))
})
