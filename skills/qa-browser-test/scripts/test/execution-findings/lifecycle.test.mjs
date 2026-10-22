import { afterEach, describe, expect, it } from 'vitest'
import { mkdtemp, readFile, rm, writeFile, mkdir, symlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { captureExecutionFinding } from '../../lib/execution-findings/lifecycle.mjs'
import { readExecutionFindings } from '../../lib/execution-findings/storage.mjs'

const roots = []
async function run() {
  const root = await mkdtemp(join(tmpdir(), 'qbt-findings-'))
  roots.push(root)
  await writeFile(join(root, 'run.json'), JSON.stringify({ run_id: 'run-one' }))
  await writeFile(join(root, 'task.json'), JSON.stringify({ run_id: 'run-one', scenarios: [] }))
  return root
}
const issue = (overrides = {}) => ({
  category: 'issue', observation_id: 'first-alert', title: 'Revenue Overview fails to open after Save',
  affected_cases: [{ id: 'case-one', name: 'Open Revenue Overview after Save' }],
  context: { run_id: 'run-one', unit_id: 'case-one', check_id: 'open', mode: 'normal', attempt: 1,
    source_revision: 'revision-one', environment: 'QA East', project: 'Sales Analytics', build: '2026.10',
    url: 'https://qa.example/MicroStrategyLibrary/app', username: 'sales.author', role: 'Author' },
  object_names: ['Revenue Overview', 'Shared Reports > Sales'],
  prerequisites: ['Revenue Overview exists in Shared Reports > Sales and is editable by sales.author.'],
  steps: ['Open https://qa.example/MicroStrategyLibrary/app.', 'Sign in as sales.author.',
    'Open Shared Reports > Sales.', 'Open Revenue Overview.', 'Click Save.'],
  expected: 'Revenue Overview opens with the saved Revenue grid.',
  actual: 'The dialog displays Document model load timeout.',
  current_state: 'Revenue Overview editor remains open with the timeout dialog visible.',
  next_action: 'Click OK on the timeout dialog, wait ten seconds, then click Save once.',
  reset: 'Close Revenue Overview without saving after the trial.',
  disposition: 'Investigating the first timeout.', trials: '1 failure in 1 attempt.',
  controls: 'Same account and build; no refresh performed.', limitations: 'Only the Save action was attempted.',
  observation: 'Save displayed Document model load timeout.', state: 'open', ...overrides,
})
afterEach(async () => { await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true }))) })

function registerReadableCaptureCase() {
  it('persists a readable issue and index before any terminal scenario result, retaining recovery history', async () => {
    const runDir = await run()
    const captured = await captureExecutionFinding({ runDir, finding: issue(), now: '2026-10-22T01:00:00Z' })
    expect(captured.stored).toBe(true)
    const first = readExecutionFindings(runDir)
    expect(first.records).toHaveLength(1)
    expect(first.records[0].readiness).toEqual({ state: 'complete', reasons: [] })
    const text = await readFile(join(runDir, first.records[0].record_path), 'utf8')
    expect(text).toContain('1. Open https://qa.example/MicroStrategyLibrary/app.')
    expect(text).toContain('Username: sales.author')
    expect(text).toContain('Revenue Overview')
    expect(text).toContain('The dialog displays Document model load timeout.')
    expect(await readFile(join(runDir, first.index_path), 'utf8')).toContain('Click OK on the timeout dialog')
    await captureExecutionFinding({ runDir, finding: issue({ record_id: captured.record_id,
      observation_id: 'retry-success', state: 'recovered', observation: 'Save succeeded after dismissing the dialog.',
      current_state: 'Revenue Overview shows the saved Revenue grid.', next_action: 'Continue to the Filter Revenue check.' }),
    now: '2026-10-22T01:00:20Z' })
    const recovered = readExecutionFindings(runDir).records[0]
    expect(recovered.state).toBe('recovered')
    expect(recovered.history.map((row) => row.observation)).toEqual([
      'Save displayed Document model load timeout.', 'Save succeeded after dismissing the dialog.',
    ])
    expect(recovered.history.map((row) => row.observed_at)).toEqual(['2026-10-22T01:00:00Z', '2026-10-22T01:00:20Z'])
    expect(JSON.parse(await readFile(join(runDir, 'task.json'), 'utf8')).scenarios).toEqual([])
  })
}

function registerIndexObjectNamesCase() {
  it('identifies exact known objects in the index when the case and action use generic names', async () => {
    const runDir = await run()
    await captureExecutionFinding({ runDir, finding: issue({ title: 'Save timed out',
      affected_cases: [{ id: 'persist', name: 'Persist a modified report' }],
      object_names: ['Revenue Overview', 'Shared Reports > Sales', 'Region equals North America'],
      next_action: 'Click OK in the Save dialog.' }) })
    const index = await readFile(join(runDir, 'execution-findings/index.md'), 'utf8')
    for (const name of ['Revenue Overview', 'Shared Reports > Sales', 'Region equals North America']) {
      expect(index).toContain(name)
    }
  })
}

function registerConcurrentObservationCase() {
  it('keeps concurrent observations and idempotent retries and repairs a missing index', async () => {
    const runDir = await run()
    const captured = await captureExecutionFinding({ runDir, finding: issue() })
    await Promise.all(Array.from({ length: 8 }, (_, index) => captureExecutionFinding({ runDir,
      finding: issue({ record_id: captured.record_id, observation_id: `parallel-${index}`,
        observation: `Recovery trial ${index} retained.` }) })))
    await captureExecutionFinding({ runDir, finding: issue() })
    await rm(join(runDir, 'execution-findings', 'index.md'))
    const state = readExecutionFindings(runDir)
    expect(state.records[0].history).toHaveLength(9)
    await captureExecutionFinding({ runDir, finding: issue() })
    expect(await readFile(join(runDir, state.index_path), 'utf8')).toContain('Revenue Overview')
    expect(readExecutionFindings(runDir).records[0].history).toHaveLength(9)
  })
}

function registerSecretRedactionCase() {
  it('redacts short known secrets, URL credentials and tokens across records, history and index', async () => {
    const runDir = await run()
    const result = await captureExecutionFinding({ runDir, secrets: ['pw'], finding: issue({
      context: { ...issue().context, url: 'https://sales:pw@qa.example/app?project=Sales&access_token=topsecret#token=fragmentsecret' },
      observation: 'Tool returned pw and https://qa.example/?api_key=anothersecret',
      actual: 'Bearer abcdef-secret', next_action: 'Retry pw once.',
    }) })
    const state = readExecutionFindings(runDir)
    const bytes = [JSON.stringify(state), await readFile(join(runDir, result.record_path), 'utf8'),
      await readFile(join(runDir, state.index_path), 'utf8')].join(' ')
    for (const secret of ['pw', 'topsecret', 'fragmentsecret', 'anothersecret', 'abcdef-secret', 'sales:']) {
      expect(bytes).not.toContain(secret)
    }
    expect(bytes).toContain('project=Sales')
    expect(bytes).toContain('[REDACTED]')
  })
}

function registerPartialAndReferenceCase() {
  it('keeps truthful partial captures and refuses reference-only complete recipes', async () => {
    const runDir = await run()
    await captureExecutionFinding({ runDir, finding: { category: 'issue', observation_id: 'partial',
      title: 'Save produced an unexpected dialog', context: { unit_id: 'case-partial' }, observation: 'Dialog appeared.' } })
    const partial = readExecutionFindings(runDir).records[0]
    expect(partial.readiness.state).toBe('partial')
    expect(await readFile(join(runDir, partial.record_path), 'utf8')).toContain('Unavailable — not observed yet.')
    await captureExecutionFinding({ runDir, finding: issue({ observation_id: 'bad-recipe',
      title: 'Observation obs-008 failed', object_names: ['fixture-A'], steps: ['See failed.md for steps.'] }) })
    expect(readExecutionFindings(runDir).records.every((row) => row.readiness.state === 'partial')).toBe(true)
  })
}

function registerTraversalAndContextCase() {
  it('rejects traversal, cross-run context and symlinked stores without touching external bytes', async () => {
    const runDir = await run()
    const outside = await run()
    await expect(captureExecutionFinding({ runDir, finding: issue({ record_id: '../escape' }) })).rejects.toThrow('INVALID_FINDING')
    await expect(captureExecutionFinding({ runDir, finding: issue({ context: { ...issue().context, run_id: 'foreign-run' } }) })).rejects.toThrow('FINDING_WRONG_RUN')
    await expect(captureExecutionFinding({ runDir, finding: issue({ evidence: ['../foreign/shot.png'] }) })).rejects.toThrow('FINDING_REFERENCE')
    await symlink(outside, join(runDir, 'execution-findings'))
    await expect(captureExecutionFinding({ runDir, finding: issue() })).rejects.toThrow('FINDING_REFERENCE')
    expect(await readFile(join(outside, 'run.json'), 'utf8')).toContain('run-one')
  })
}

function registerUnwritableStoreCase() {
  it('bounds persistence retries and visibly pauses only the affected executor when the store is unwritable', async () => {
    const runDir = await run()
    await writeFile(join(runDir, 'execution-findings'), 'not a directory')
    const notices = []
    await expect(captureExecutionFinding({ runDir, finding: issue(), onFailure: (notice) => notices.push(notice) }))
      .rejects.toThrow('EXECUTION_FINDINGS_CAPTURE_PAUSED')
    expect(notices).toHaveLength(1)
    expect(notices[0]).toMatchObject({ paused: true, unit_id: 'case-one', attempts: 3 })
    const state = readExecutionFindings(runDir)
    expect(state.failures[0]).toMatchObject({ unit_id: 'case-one', paused: true })
    expect(state.failures[0].next_action).toContain('Restore writable')
  })
}

function registerForgedPointerAndSessionUrlCase() {
  it('redacts session URL path/query secrets and refuses forged cross-run record pointers on read', async () => {
    const runDir = await run()
    const result = await captureExecutionFinding({ runDir, finding: issue({
      context: { ...issue().context, url: 'https://qa.example/session/pathsecret/app?sid=querysecret&project=Sales' } }) })
    expect(JSON.stringify(readExecutionFindings(runDir))).not.toContain('pathsecret')
    expect(JSON.stringify(readExecutionFindings(runDir))).not.toContain('querysecret')
    const jsonPath = join(runDir, result.record_path.replace(/\.md$/, '.json'))
    const record = JSON.parse(await readFile(jsonPath, 'utf8'))
    await writeFile(jsonPath, JSON.stringify({ ...record, record_path: '../other-run/problem.md' }))
    expect(readExecutionFindings(runDir).records).toHaveLength(0)
    expect(readExecutionFindings(runDir).errors[0].code).toBe('EXECUTION_FINDINGS_UNREADABLE')
  })
}

describe('execution finding public capture/read lifecycle', () => {
  registerReadableCaptureCase()
  registerIndexObjectNamesCase()
  registerConcurrentObservationCase()
  registerSecretRedactionCase()
  registerPartialAndReferenceCase()
  registerTraversalAndContextCase()
  registerUnwritableStoreCase()
  registerForgedPointerAndSessionUrlCase()
})
