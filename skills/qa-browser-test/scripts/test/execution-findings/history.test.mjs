import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { afterEach, expect, it } from 'vitest'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { spawnSync } from 'node:child_process'
import { captureExecutionFinding } from '../../lib/execution-findings/lifecycle.mjs'
import { readExecutionFindings } from '../../lib/execution-findings/storage.mjs'

const roots = []
afterEach(async () => Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true }))))
async function run() {
  const root = await mkdtemp(join(tmpdir(), 'qbt-history-'))
  roots.push(root)
  await writeFile(join(root, 'run.json'), JSON.stringify({ run_id: 'history-run' }))
  return root
}
const recipe = (overrides = {}) => ({ category: 'issue', observation_id: 'save-first', title: 'Save Revenue Overview timed out',
  context: { unit_id: 'save-revenue', check_id: 'save', mode: 'normal', attempt: 1, environment: 'QA East',
    project: 'Sales Analytics', build: '2026.10', source_revision: 'source-one',
    url: 'https://qa.example/Library/app', username: 'sales.author', role: 'Author' },
  affected_cases: [{ id: 'save-revenue', name: 'Save Revenue Overview' }], object_names: ['Revenue Overview'],
  prerequisites: ['Revenue Overview is open in edit mode.'], steps: ['Click Save.'],
  expected: 'Revenue Overview saves.', actual: 'Document model load timeout is displayed.',
  current_state: 'Timeout dialog is visible.', next_action: 'Click OK.', reset: 'Close without saving.',
  observation: 'Save timed out.', evidence: ['first.png'], ...overrides })

it('retains the complete prior recipe and attribution when a retry changes the current recipe', async () => {
  const runDir = await run()
  const first = await captureExecutionFinding({ runDir, finding: recipe(), now: '2026-10-22T01:00:00Z' })
  await captureExecutionFinding({ runDir, finding: recipe({ record_id: first.record_id, observation_id: 'save-retry',
    context: { ...recipe().context, attempt: 2 }, steps: ['Click OK.', 'Click Save.'],
    prerequisites: ['Dismiss the timeout dialog before the second Save.'], actual: 'Revenue Overview saves.',
    state: 'recovered', evidence: ['retry.png'] }), now: '2026-10-22T01:01:00Z' })
  const record = readExecutionFindings(runDir).records[0]
  expect(record.history[0]).toMatchObject({ steps: ['Click Save.'], prerequisites: ['Revenue Overview is open in edit mode.'],
    object_names: ['Revenue Overview'], expected: 'Revenue Overview saves.', reset: 'Close without saving.', evidence: ['first.png'] })
  expect(record.history[1]).toMatchObject({ steps: ['Click OK.', 'Click Save.'], evidence: ['retry.png'], attempt: 2 })
  const markdown = await readFile(join(runDir, record.record_path), 'utf8')
  expect(markdown).toContain('2026-10-22T01:00:00Z')
  expect(markdown).toContain('Revenue Overview is open in edit mode.')
})

it('separates material reproduction contexts without borrowing old steps or evidence', async () => {
  const runDir = await run()
  const first = await captureExecutionFinding({ runDir, finding: recipe() })
  await captureExecutionFinding({ runDir, finding: { category: 'issue', record_id: first.record_id,
    observation_id: 'other-account', context: { unit_id: 'save-revenue', attempt: 2,
      username: 'sales.viewer', build: '2026.11', url: 'https://other.example/Library/app' },
    observation: 'The viewer also sees a timeout.', actual: 'Timeout displayed for sales.viewer.' } })
  const record = readExecutionFindings(runDir).records[0]
  expect(record.history[0].context.username).toBe('sales.author')
  expect(record.history[0].steps).toEqual(['Click Save.'])
  expect(record.history[1].context_id).not.toBe(record.history[0].context_id)
  expect(record.steps).toEqual([])
  expect(record.evidence).toEqual([])
  expect(record.current_state).toContain('Unavailable')
  expect(record.context.source_revision).toContain('Unavailable')
})

it('allows unknown context enrichment and shares an issue across cases without losing associations', async () => {
  const runDir = await run()
  const first = await captureExecutionFinding({ runDir, finding: recipe({ context: { unit_id: 'save-revenue' } }) })
  await captureExecutionFinding({ runDir, finding: recipe({ record_id: first.record_id, observation_id: 'known-user' }) })
  const enriched = readExecutionFindings(runDir).records[0]
  expect(enriched.steps).toEqual(['Click Save.'])
  expect(enriched.context.username).toBe('sales.author')
  const shared = await captureExecutionFinding({ runDir, finding: recipe({ observation_id: 'other-case',
    context: { ...recipe().context, unit_id: 'save-copy', check_id: 'save-copy' },
    affected_cases: [{ id: 'save-copy', name: 'Save a copy of Revenue Overview' }] }) })
  // Automatic identity excludes unit/check coordinates; material context still separates recipes.
  const normal = await captureExecutionFinding({ runDir, finding: recipe({ observation_id: 'normal-case' }) })
  expect(shared.record_id).toBe(normal.record_id)
  const record = readExecutionFindings(runDir).records.find((row) => row.record_id === normal.record_id)
  expect(record.affected_cases.map((row) => row.name).sort()).toEqual(['Save Revenue Overview', 'Save a copy of Revenue Overview'].sort())
})

it('restart read physically repairs interrupted Markdown and index without duplicating observations', async () => {
  const runDir = await run()
  const first = await captureExecutionFinding({ runDir, finding: recipe() })
  await rm(join(runDir, first.record_path))
  await writeFile(join(runDir, 'execution-findings', 'index.md'), 'Interrupted stale index')
  const entry = resolve(import.meta.dirname, '../../executionFinding.mjs')
  const child = spawnSync(process.execPath, [entry, 'read', runDir], { encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
  expect(child.status, child.stderr).toBe(0)
  expect(JSON.parse(child.stdout).records[0].history).toHaveLength(1)
  expect(await readFile(join(runDir, first.record_path), 'utf8')).toContain('1. Click Save.')
  expect(await readFile(join(runDir, 'execution-findings', 'index.md'), 'utf8')).toContain('Save Revenue Overview timed out')
})

it('preserves exact safe SPA routes while redacting secret-bearing fragments at capture/read', async () => {
  const runDir = await run()
  const first = await captureExecutionFinding({ runDir, finding: recipe({ context: { ...recipe().context,
    url: 'https://qa.example/Library/app#/project/Sales/report/Revenue/edit?view=grid&access_token=fragment-secret' } }) })
  const record = readExecutionFindings(runDir).records[0]
  expect(record.context.url).toBe('https://qa.example/Library/app#/project/Sales/report/Revenue/edit?view=grid&access_token=[REDACTED]')
  expect(await readFile(join(runDir, first.record_path), 'utf8')).not.toContain('fragment-secret')
  const route = await captureExecutionFinding({ runDir, finding: recipe({ context: { ...recipe().context,
    url: 'https://qa.example/Library/app#/project/Sales/report/Revenue/view' } }) })
  expect(route.record_id).not.toBe(first.record_id)
})

it('never assigns earlier evidence or reconstructed provenance to a fresh observed retry', async () => {
  const runDir = await run()
  const first = await captureExecutionFinding({ runDir, finding: recipe({
    provenance: { kind: 'reconstructed', source_path: 'scenarios/save-revenue/result.json',
      source_sha256: 'a'.repeat(64), observation_time: '2026-10-14T05:49:42Z', reconstructed_at: '2026-10-22T01:00:00Z' } }) })
  await captureExecutionFinding({ runDir, finding: { category: 'issue', record_id: first.record_id,
    observation_id: 'live-retry', context: { attempt: 2 }, actual: 'The new retry timed out.' } })
  const record = readExecutionFindings(runDir).records[0]
  expect(record.evidence).toEqual([])
  expect(record.history[0].evidence).toEqual(['first.png'])
  expect(record.history[1].evidence).toEqual([])
  expect(record.history[0].provenance.kind).toBe('reconstructed')
  expect(record.history[1].provenance).toBeUndefined()
})

it('preserves observed object state and starts a fresh recipe when that state materially changes', async () => {
  const runDir = await run()
  const first = await captureExecutionFinding({ runDir, finding: recipe({ context: { ...recipe().context,
    object_state: 'Revenue Overview is an unsaved editor with Region East selected.' } }) })
  await captureExecutionFinding({ runDir, finding: { category: 'issue', record_id: first.record_id,
    observation_id: 'saved-object', context: { object_state: 'Revenue Overview is saved with Region West selected.' },
    actual: 'The saved report also displays a timeout.' } })
  const record = readExecutionFindings(runDir).records[0]
  expect(record.history[0].context.object_state).toBe('Revenue Overview is an unsaved editor with Region East selected.')
  expect(record.context.object_state).toBe('Revenue Overview is saved with Region West selected.')
  expect(record.steps).toEqual([])
  expect(record.evidence).toEqual([])
})
