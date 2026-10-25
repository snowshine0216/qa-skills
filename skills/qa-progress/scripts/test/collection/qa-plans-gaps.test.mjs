import { chmodSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, test } from 'vitest'
import { runQaProgressCli } from '../../lib/core/cli.mjs'
import { projectRead } from '../../lib/collection/project.mjs'
import { createEvidenceStore } from '../../../../../lib/q4-workflow/evidence/store.mjs'
import { assertSafeContent } from '../../../../../lib/q4-workflow/evidence/safety.mjs'
import { snapshot, tempTree, writeRun } from '../../../../../lib/qa-plans/run-reader/tests/fixtures.mjs'

const cleanups = []
afterEach(() => cleanups.splice(0).forEach(cleanup => cleanup()))
const MARKER = 'synthetic-review-placeholder'
const UNSAFE = `password=${MARKER}`
const REQUEST = { now: '2026-10-24T18:00:00+08:00', periodStart: '2026-10-01T00:00:00+08:00',
  actor: 'qa-progress-collector', principal: 'local-qa-plans-reader', sources: [{ sourceId: 'qa-plans' }] }

function workspace() {
  const plans = tempTree()
  const root = mkdtempSync(join(realpathSync(tmpdir()), 'qa-progress-gaps-'))
  cleanups.push(() => { plans.dispose(); rmSync(root, { recursive: true, force: true }) })
  const input = join(root, 'input.json')
  writeFileSync(input, JSON.stringify(REQUEST))
  return { plans: plans.root, store: join(root, 'store'), collect: () => runQaProgressCli(
    ['collect', '--input', input, '--fixture-root', join(root, 'store')],
    { env: { QA_PLANS_ROOT: plans.root }, localConfig: () => ({}) }) }
}

test.each([
  ['error-only unsafe', 'broken', UNSAFE],
  ['sourcePath-only unsafe input', UNSAFE, 'not-a-date'],
  ['both unsafe inputs', UNSAFE, UNSAFE],
])('public collect isolates %s and retains the good run with safe readback', async (_, name, start) => {
  const space = workspace()
  writeRun(space.plans, { name: 'good' })
  writeRun(space.plans, { name, start })
  const before = snapshot(space.plans)
  chmodSync(space.plans, 0o555)
  let result
  try { result = await space.collect() } finally { chmodSync(space.plans, 0o755) }
  expect(snapshot(space.plans)).toEqual(before)
  expect(result).toMatchObject({ exitCode: 0, disposition: 'partial', effects: { externalWrites: 0 } })
  const inventory = result.inventories.find(item => item.sourceId === 'qa-plans')
  expect(inventory.members.map(member => member.key)).toEqual(['BCIN-1/good'])
  const gap = inventory.gaps.find(item => item.code === 'run-malformed')
  expect(Object.keys(gap).sort()).toEqual(['code', 'error', 'sourcePath'])
  expect(Object.values(gap).every(value => typeof value === 'string')).toBe(true)
  expect(() => assertSafeContent(gap)).not.toThrow()
  if (name === 'broken') expect(gap.sourcePath).toBe('BCIN-1/runs/broken/test-results.md')
  else expect(gap.sourcePath).toMatch(/^sha256:[0-9a-f]{64}$/)
  expect(result.saved.every(item => item.readback)).toBe(true)
  const stored = await createEvidenceStore({ fixtureRoot: space.store, collection: 'progress' }).read(inventory.inventoryId)
  expect(stored.snapshot).toMatchObject({ status: 'partial', members: [{ key: 'BCIN-1/good' }],
    gaps: expect.arrayContaining([gap]) })
  expect(JSON.stringify(result)).not.toContain(MARKER)
  expect(JSON.stringify(snapshot(space.store))).not.toContain(MARKER)
  const replay = await space.collect()
  expect(replay.inventories[0].gaps.find(item => item.code === 'run-malformed')).toEqual(gap)
})

const projectGaps = skipped => projectRead({ definition: { kind: 'qa-plans' },
  search: { status: 'complete', issues: [], pages: [], skipped }, histories: [], conflicts: [] }).gaps

test.each(['Bearer synthetic-review-placeholder', 'api_key=synthetic-review-placeholder',
  'authorization: synthetic-review-placeholder', 'https://user:synthetic-review-placeholder@host']) (
  'the emitted gap screens every text field with the store scanner: %s', unsafe => {
    const gaps = projectGaps([{ sourcePath: unsafe, error: 'ordinary diagnostic', token: MARKER },
      { sourcePath: 'BCIN-1/runs/safe/test-results.md', error: unsafe }])
    expect(gaps[0]).toEqual({ code: 'run-malformed', sourcePath: expect.stringMatching(/^sha256:[0-9a-f]{64}$/),
      error: 'ordinary diagnostic' })
    expect(gaps[1].sourcePath).toBe('BCIN-1/runs/safe/test-results.md')
    expect(gaps.every(gap => Object.values(gap).every(value => typeof value === 'string'))).toBe(true)
    expect(() => assertSafeContent(gaps)).not.toThrow()
    expect(JSON.stringify(gaps)).not.toContain(MARKER)
  })

test.each([undefined, null, 42, false, [UNSAFE], { password: MARKER }].map(value => [value]))(
  'the emitted gap projects invalid field types to safe strings: %j', value => {
    const [gap] = projectGaps([{ sourcePath: value, error: value, code: UNSAFE, extra: UNSAFE }])
    expect(Object.keys(gap).sort()).toEqual(['code', 'error', 'sourcePath'])
    expect(gap.code).toBe('run-malformed')
    expect(Object.values(gap).every(item => typeof item === 'string')).toBe(true)
    expect(() => assertSafeContent(gap)).not.toThrow()
    expect(JSON.stringify(gap)).not.toContain(MARKER)
  })

test('unsafe run references are stable and distinguish separate skipped runs', () => {
  const entries = ['one', 'two'].map(name => ({ sourcePath: `BCIN-1/runs/${UNSAFE}-${name}/test-results.md`, error: 'bad date' }))
  const gaps = projectGaps(entries)
  expect(new Set(gaps.map(gap => gap.sourcePath)).size).toBe(2)
  expect(projectGaps(entries)).toEqual(gaps)
  expect(() => assertSafeContent(gaps)).not.toThrow()
})
