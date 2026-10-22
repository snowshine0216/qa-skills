import { afterEach, expect, it } from 'vitest'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { captureCaseDisposition, captureObservedOutage } from '../../lib/execution-findings/caseDispositions.mjs'
import { readExecutionFindings } from '../../lib/execution-findings/storage.mjs'
import { captureExecutionFinding } from '../../lib/execution-findings/lifecycle.mjs'

const roots = []
afterEach(async () => Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true }))))
async function run() {
  const runDir = await mkdtemp(join(tmpdir(), 'qbt-dispositions-'))
  roots.push(runDir)
  await writeFile(join(runDir, 'run.json'), JSON.stringify({ run_id: 'case-run' }))
  return runDir
}
const context = { unit_id: 'open-sales', mode: 'normal', attempt: 1, environment: 'QA East',
  project: 'Sales Analytics', build: '2026.10', url: 'https://qa.example/Library/#/home', username: 'sales.author', role: 'Author' }
const details = {
  object_names: ['Revenue Overview', 'Shared Reports > Sales'],
  prerequisites: ['Revenue Overview exists in Shared Reports > Sales with edit access for sales.author.'],
  steps: ['Open https://qa.example/Library/#/home.', 'Sign in as sales.author.', 'Open Shared Reports > Sales.', 'Open Revenue Overview.'],
  intended_steps: ['Click File > Save As.', 'Enter Revenue Overview Copy in Name.', 'Click Save.'],
  expected: 'Revenue Overview opens and permits Save As.', actual: 'Service unavailable is shown before Revenue Overview opens.',
  current_state: 'Library home shows Service unavailable.', next_action: 'Refresh https://qa.example/Library/#/home after service recovery, open Shared Reports > Sales > Revenue Overview, then click File > Save As.',
  reset: 'No report was modified; close the Service unavailable dialog with OK.',
  trials: 'One failed opening attempt.', controls: 'Same account and build throughout the trial.', limitations: 'Save As was not attempted.' }

it('captures one observed outage and five independent self-contained blockers without changing results', async () => {
  const runDir = await run()
  const cases = Array.from({ length: 5 }, (_, index) => ({ scenario: { id: `save-${index}`, title: `Save Revenue Overview Copy ${index}` },
    reason: { code: 'SERVICE_UNAVAILABLE', detail: 'Library shows Service unavailable before opening Revenue Overview.' },
    context: { ...context, unit_id: `save-${index}` }, details: { ...details,
      intended_steps: ['Click File > Save As.', `Enter Revenue Overview Copy ${index} in Name.`, 'Click Save.'],
      next_action: `${details.next_action} Enter Revenue Overview Copy ${index} in Name, then click Save.` } }))
  await captureObservedOutage({ runDir, issue: { title: 'Library cannot open Revenue Overview during the observed service outage',
    observation_id: 'observed-outage', context, disposition: 'Opening failed during the observed outage.', ...details }, cases, secrets: [] })
  const state = readExecutionFindings(runDir)
  expect(state.records.filter((row) => row.category === 'issue')).toHaveLength(1)
  expect(state.records.filter((row) => row.category === 'blocker')).toHaveLength(5)
  const issue = state.records.find((row) => row.category === 'issue')
  expect(issue.readiness).toEqual({ state: 'complete', reasons: [] })
  expect(await readFile(join(runDir, state.index_path), 'utf8')).toContain('Category: Case blocker')
  for (const blocker of state.records.filter((row) => row.category === 'blocker')) {
    expect(blocker.related_records).toEqual([{ record_id: issue.record_id, category: 'issue', title: issue.title }])
    expect(blocker.readiness).toEqual({ state: 'complete', reasons: [] })
    const text = await readFile(join(runDir, blocker.record_path), 'utf8')
    expect(text).toContain('Username: sales.author')
    expect(text).toContain('4. Open Revenue Overview.')
    expect(text).toContain('## Intended steps — not attempted')
    expect(text).toContain(`2. Enter ${blocker.affected_cases[0].name.replace('Save ', '')} in Name.`)
    expect(text).toContain('Service unavailable is shown before Revenue Overview opens.')
  }
})

it('retains authored v2 check actions as unattempted intentions without changing the conditional status', async () => {
  const runDir = await run()
  const scenario = { id: 'verify-revenue', title: 'Verify Revenue Overview ascending Revenue sort', status: 'deferred',
    checks: [{ check_id: 'sort', status: 'conditional', description: 'Click Revenue > Sort Ascending and verify increasing Revenue values.' }] }
  await captureCaseDisposition({ runDir, category: 'excluded_case', scenario, secrets: [],
    reason: 'An authorized operator deferred this verification until the Revenue data load completes.' })
  const record = readExecutionFindings(runDir).records[0]
  expect(record.intended_steps).toEqual(['Click Revenue > Sort Ascending and verify increasing Revenue values.'])
  expect(record.steps).toEqual([])
  expect(scenario.checks[0].status).toBe('conditional')
})

it('keeps a pre-login exclusion truthful and retains the original decision during enrichment', async () => {
  const runDir = await run()
  const scenario = { id: 'save-manually', title: 'Save Revenue Overview with a screen reader', status: 'manual_only',
    steps: [{ action: 'Open Revenue Overview.' }, { action: 'Activate File > Save using the screen reader.' }] }
  const first = await captureCaseDisposition({ runDir, scenario, category: 'excluded_case', secrets: [],
    reason: 'An authorized screen-reader operator must perform this case.',
    details: { next_action: 'Assign an authorized screen-reader operator to open Revenue Overview and activate File > Save.' } })
  const original = readExecutionFindings(runDir).records[0]
  expect(original.context.url).toContain('Unavailable')
  expect(original.context.username).toContain('Unavailable')
  expect(original.steps).toEqual([])
  expect(original.intended_steps).toEqual(['Open Revenue Overview.', 'Activate File > Save using the screen reader.'])
  expect(original.readiness.state).toBe('partial')
  await captureExecutionFinding({ runDir, secrets: [], finding: { category: 'excluded_case', record_id: first.record_id,
    observation_id: 'operator-authorized', original_disposition: 'pending', decision_reason: 'Execution now authorized.',
    state: 'resolved', observation: 'An authorized operator accepted the case.', context,
    ...details, disposition: 'Execution permitted; no result has been recorded.' } })
  const enriched = readExecutionFindings(runDir).records[0]
  expect(enriched.original_disposition).toBe('manual_only')
  expect(enriched.original_decision_reason).toBe('An authorized screen-reader operator must perform this case.')
  expect(enriched.history).toHaveLength(2)
})

it('accepts supporting observation labels but rejects recipes that replace exact facts with references', async () => {
  const runDir = await run()
  const capture = (id, overrides) => captureExecutionFinding({ runDir, secrets: [], finding: { category: 'issue',
    observation_id: id, record_id: id, title: 'OBS-009 — Revenue Overview cannot open after Save', context,
    ...details, disposition: 'Opening blocked on the first trial.', ...overrides } })
  await capture('complete', {})
  await capture('reference', { prerequisites: ['See failed.md for prerequisites.'] })
  await capture('alias', { object_names: ['fixture-A'] })
  expect(readExecutionFindings(runDir).records.map((row) => [row.record_id, row.readiness.state]).sort())
    .toEqual([['alias', 'partial'], ['complete', 'complete'], ['reference', 'partial']])
})
