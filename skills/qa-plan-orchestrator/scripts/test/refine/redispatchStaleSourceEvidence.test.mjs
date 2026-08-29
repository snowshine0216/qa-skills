import { describe, it, expect, afterEach } from 'vitest'
import { existsSync, mkdtempSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { OrchestratorSpawnSignal } from '../../lib/spawnAgents.mjs'
import { redispatchStaleSourceEvidence } from '../../lib/refine/redispatchStaleSourceEvidence.mjs'

const FID = 'BCIN-1'

const liveTask = (families = ['jira', 'github']) => ({
  requested_source_families: families,
  generator: 'simplified',
})
const frozenTask = (families = ['jira', 'github']) => ({
  requested_source_families: families,
  generator: 'simplified',
  frozen_evidence: { manifest_digest: 'lock' },
})
const comprehensiveTask = (families = ['jira', 'github']) => ({
  requested_source_families: families,
  generator: 'comprehensive',
})

const okFetchTree = async () => ({
  members: [{ key: FID, type: 'Feature', created: '2026-01-01T00:00:00Z' }],
  failures: [],
})

function writeEvidenceState(runDir, sources) {
  writeFileSync(
    join(runDir, 'context', `evidence_state_${FID}.json`),
    JSON.stringify({ feature_id: FID, generated_at: '2026-01-01T00:00:00.000Z', sources }, null, 2),
  )
}

function writeGithub(runDir, { status = 'available', diff, trace } = {}) {
  writeFileSync(join(runDir, 'context', `github_diff_${FID}.md`), diff ?? `Evidence-Status: ${status}\n\nFound PR-1.`)
  writeFileSync(
    join(runDir, 'context', `github_traceability_${FID}.md`),
    trace ?? '## GitHub Traceability\n\n| PR-1 | pull_request | ...',
  )
}

function writeJira(runDir, issue = 'OLD JIRA', related = 'OLD RELATED') {
  writeFileSync(join(runDir, 'context', `jira_issue_${FID}.md`), issue)
  writeFileSync(join(runDir, 'context', `jira_related_issues_${FID}.md`), related)
}

function writeInventory(runDir, body = '{"schema_version":1,"retained_keys":["BCIN-1"]}\n') {
  writeFileSync(join(runDir, 'context', `phase1_key_inventory_${FID}.json`), body)
}

function writeSidecar(runDir, round) {
  writeFileSync(join(runDir, `refine_recapture_${FID}.json`), `${JSON.stringify(round, null, 2)}\n`)
}

function rootHasPrefix(runDir, prefix) {
  return readdirSync(runDir).some((name) => name.startsWith(prefix))
}

function githubAvailableSources() {
  return {
    jira: { status: 'available', update_marker: '2026-01-01T00:00:00.000Z', artifact_digest: 'd', failure_reason: null },
    github: { status: 'available', update_marker: '2026-01-01T00:00:00.000Z', artifact_digest: 'd', failure_reason: null },
  }
}

describe('redispatchStaleSourceEvidence', () => {
  let runDir
  afterEach(() => {
    if (runDir) { rmSync(runDir, { recursive: true, force: true }); runDir = undefined }
  })

  function setup(sources, extras = {}) {
    runDir = mkdtempSync(join(tmpdir(), 'refine-evidence-redispatch-'))
    mkdirSync(join(runDir, 'context'), { recursive: true })
    writeEvidenceState(runDir, sources)
    if (extras.jira !== false) writeJira(runDir, extras.jiraIssue)
    if (extras.github !== false) writeGithub(runDir, extras.github || { status: extras.githubStatus || 'available' })
    if (extras.inventory !== false) writeInventory(runDir, extras.inventoryBody)
    return runDir
  }

  it('returns {redispatched: []} and never dispatches when evidence_state_<KEY>.json does not exist', async () => {
    runDir = mkdtempSync(join(tmpdir(), 'refine-evidence-redispatch-'))
    mkdirSync(join(runDir, 'context'), { recursive: true })
    let dispatched = false
    const result = await redispatchStaleSourceEvidence(
      { featureId: FID, runDir, task: liveTask(['github']), run: {} },
      { fetchTree: okFetchTree, dispatchFn: async () => { dispatched = true } },
    )
    expect(result).toEqual({ redispatched: [] })
    expect(dispatched).toBe(false)
  })

  it('live simplified dispatches an available GitHub source; context stays; a _pre-refine_ copy exists', async () => {
    setup(githubAvailableSources())
    const calls = []
    const result = await redispatchStaleSourceEvidence(
      { featureId: FID, runDir, task: liveTask(['github']), run: {} },
      {
        fetchTree: okFetchTree,
        dispatchFn: async (...args) => {
          calls.push(args)
          writeFileSync(args[2], 'ok\n')
        },
      },
    )
    expect(result).toEqual({ redispatched: ['github'] })
    expect(calls).toHaveLength(1)
    expect(calls[0][2]).toContain(`refine_github_${FID}_output.md`)
    expect(existsSync(join(runDir, 'context', `github_diff_${FID}.md`))).toBe(true)
    expect(existsSync(join(runDir, 'context', `github_traceability_${FID}.md`))).toBe(true)
    expect(rootHasPrefix(runDir, `github_diff_${FID}_pre-refine_`)).toBe(true)
    expect(rootHasPrefix(runDir, `github_traceability_${FID}_pre-refine_`)).toBe(true)
  })

  it('copies existing artifacts to run-dir root and leaves context/ in place after dispatch returns', async () => {
    setup({ github: { status: 'unavailable', update_marker: null, artifact_digest: null, failure_reason: 'gh auth status failed' } }, {
      github: { status: 'unavailable', diff: 'FETCH_FAILED: gh auth status failed', trace: '## GitHub Traceability\n\n_no matching changes found_' },
    })
    const calls = []
    const result = await redispatchStaleSourceEvidence(
      { featureId: FID, runDir, task: liveTask(['github']), run: {} },
      {
        fetchTree: okFetchTree,
        dispatchFn: async (...args) => {
          calls.push(args)
          writeGithub(runDir, { status: 'available' })
          writeFileSync(args[2], 'ok\n')
        },
      },
    )
    expect(result).toEqual({ redispatched: ['github'] })
    expect(calls[0][0]).toContain('github')
    expect(calls[0][1]).toContain('github evidence sub-agent')
    expect(calls[0][2]).toContain(`refine_github_${FID}_output.md`)
    expect(existsSync(join(runDir, 'context', `github_diff_${FID}.md`))).toBe(true)
    expect(existsSync(join(runDir, 'context', `github_traceability_${FID}.md`))).toBe(true)
    expect(rootHasPrefix(runDir, `github_diff_${FID}_pre-refine_`)).toBe(true)
    expect(rootHasPrefix(runDir, `github_traceability_${FID}_pre-refine_`)).toBe(true)
  })

  it('only redispatches sources present in task.requested_source_families', async () => {
    setup({ github: { status: 'unavailable', update_marker: null, artifact_digest: null, failure_reason: 'x' } })
    const families = []
    const result = await redispatchStaleSourceEvidence(
      { featureId: FID, runDir, task: liveTask(['jira']), run: {} },
      {
        fetchTree: okFetchTree,
        dispatchFn: async (id) => { families.push(id) },
      },
    )
    expect(result).toEqual({ redispatched: ['jira'] })
    expect(families.some((id) => id.includes('github'))).toBe(false)
    expect(families.some((id) => id.includes('jira'))).toBe(true)
  })

  it('dispatches jira then github, and still calls GitHub when Jira bytes are unchanged', async () => {
    setup(githubAvailableSources(), { jiraIssue: 'UNCHANGED JIRA' })
    const order = []
    const jiraPath = join(runDir, 'context', `jira_issue_${FID}.md`)
    const beforeJira = readFileSync(jiraPath, 'utf8')
    await redispatchStaleSourceEvidence(
      { featureId: FID, runDir, task: liveTask(), run: {} },
      {
        fetchTree: okFetchTree,
        dispatchFn: async (id, _prompt, outputFile) => {
          order.push(id.includes('jira') ? 'jira' : id.includes('github') ? 'github' : id)
          writeFileSync(outputFile, 'ok\n')
        },
      },
    )
    expect(order).toEqual(['jira', 'github'])
    expect(readFileSync(jiraPath, 'utf8')).toBe(beforeJira)
  })

  it('invokes live inventory refresh before GitHub dispatch', async () => {
    setup(githubAvailableSources())
    const order = []
    await redispatchStaleSourceEvidence(
      { featureId: FID, runDir, task: liveTask(), run: {} },
      {
        fetchTree: async () => {
          order.push('fetchTree')
          return okFetchTree()
        },
        dispatchFn: async (id, _prompt, outputFile) => {
          order.push(id.includes('jira') ? 'jira' : id.includes('github') ? 'github' : id)
          writeFileSync(outputFile, 'ok\n')
        },
      },
    )
    expect(order).toEqual(['fetchTree', 'jira', 'github'])
  })

  it('inventory throw restores the inventory snapshot and does not dispatch GitHub', async () => {
    const previous = '{"schema_version":1,"retained_keys":["BCIN-1"],"note":"previous"}\n'
    setup(githubAvailableSources(), { inventoryBody: previous })
    const inventoryPath = join(runDir, 'context', `phase1_key_inventory_${FID}.json`)
    const families = []
    await expect(redispatchStaleSourceEvidence(
      { featureId: FID, runDir, task: liveTask(), run: {} },
      {
        fetchTree: async () => { throw new Error('jira tree offline') },
        dispatchFn: async (id) => { families.push(id) },
      },
    )).rejects.toThrow(/look failed[\s\S]*previous artifacts were restored/)
    expect(readFileSync(inventoryPath, 'utf8')).toBe(previous)
    expect(families.some((id) => id.includes('github'))).toBe(false)
  })

  it('injected GitHub failure restores context/github_traceability bytes and never writes legitimately_empty', async () => {
    const trace = '## GitHub Traceability\n\nORIGINAL TRACE\n'
    setup(githubAvailableSources(), { github: { status: 'available', trace } })
    writeJira(runDir, 'OLD JIRA')
    const tracePath = join(runDir, 'context', `github_traceability_${FID}.md`)
    const jiraPath = join(runDir, 'context', `jira_issue_${FID}.md`)
    const beforeTrace = readFileSync(tracePath, 'utf8')
    await expect(redispatchStaleSourceEvidence(
      { featureId: FID, runDir, task: liveTask(), run: {} },
      {
        fetchTree: okFetchTree,
        dispatchFn: async (id, _prompt, outputFile) => {
          if (id.includes('jira')) {
            writeFileSync(jiraPath, 'NEW JIRA')
            writeFileSync(outputFile, 'ok\n')
            return
          }
          writeFileSync(tracePath, '## GitHub Traceability\n\nMUTATED\n')
          throw new Error('github auth failed')
        },
      },
    )).rejects.toThrow(/look failed[\s\S]*previous artifacts were restored/)
    expect(readFileSync(tracePath, 'utf8')).toBe(beforeTrace)
    expect(readFileSync(jiraPath, 'utf8')).toBe('OLD JIRA')
    const evidenceState = JSON.parse(readFileSync(join(runDir, 'context', `evidence_state_${FID}.json`), 'utf8'))
    expect(evidenceState.sources.github.status).toBe('available')
    expect(JSON.stringify(evidenceState)).not.toMatch(/legitimately_empty/)
    expect(existsSync(join(runDir, `refine_recapture_${FID}.json`))).toBe(false)
  })

  it('unavailable GitHub look after dispatch restores snapshots and does not classify legitimately_empty', async () => {
    setup(githubAvailableSources())
    const tracePath = join(runDir, 'context', `github_traceability_${FID}.md`)
    const beforeTrace = readFileSync(tracePath, 'utf8')
    await expect(redispatchStaleSourceEvidence(
      { featureId: FID, runDir, task: liveTask(['github']), run: {} },
      {
        fetchTree: okFetchTree,
        dispatchFn: async (_id, _prompt, outputFile) => {
          writeGithub(runDir, { status: 'unavailable', diff: 'Evidence-Status: unavailable\n\nFETCH_FAILED', trace: 'MUTATED TRACE' })
          writeFileSync(outputFile, 'ok\n')
        },
      },
    )).rejects.toThrow(/look failed[\s\S]*previous artifacts were restored/)
    expect(readFileSync(tracePath, 'utf8')).toBe(beforeTrace)
    const evidenceState = JSON.parse(readFileSync(join(runDir, 'context', `evidence_state_${FID}.json`), 'utf8'))
    expect(evidenceState.sources.github.status).not.toBe('legitimately_empty')
  })

  it('propagates OrchestratorSpawnSignal from the dispatch uncaught (SIGNAL PROTOCOL)', async () => {
    setup({ github: { status: 'pre_implementation', update_marker: null, artifact_digest: null, failure_reason: null } })
    await expect(redispatchStaleSourceEvidence(
      { featureId: FID, runDir, task: liveTask(['github']), run: {} },
      {
        fetchTree: okFetchTree,
        dispatchFn: async () => { throw new OrchestratorSpawnSignal('/x/.orch-refine-evidence-manifest.json') },
      },
    )).rejects.toBeInstanceOf(OrchestratorSpawnSignal)
    expect(existsSync(join(runDir, 'context', `github_diff_${FID}.md`))).toBe(true)
    expect(existsSync(join(runDir, `refine_recapture_${FID}.json`))).toBe(true)
  })

  it('a later resume of the same round (sidecar complete or family ok) does not re-dispatch', async () => {
    setup(githubAvailableSources())
    writeSidecar(runDir, { ts: '20260101_000000Z', families: { jira: 'ok', github: 'ok' }, complete: true })
    let dispatched = false
    const result = await redispatchStaleSourceEvidence(
      { featureId: FID, runDir, task: liveTask(), run: {} },
      { fetchTree: okFetchTree, dispatchFn: async () => { dispatched = true } },
    )
    expect(result).toEqual({ redispatched: [] })
    expect(dispatched).toBe(false)
  })

  it('a pending family on resume still calls dispatchFn; an ok family is skipped', async () => {
    setup(githubAvailableSources())
    writeSidecar(runDir, { ts: '20260101_000000Z', families: { jira: 'ok', github: 'pending' }, complete: false })
    const order = []
    await redispatchStaleSourceEvidence(
      { featureId: FID, runDir, task: liveTask(), run: {} },
      {
        fetchTree: async () => { order.push('fetchTree'); return okFetchTree() },
        dispatchFn: async (id, _prompt, outputFile) => {
          order.push(id.includes('jira') ? 'jira' : id.includes('github') ? 'github' : id)
          writeFileSync(outputFile, 'ok\n')
        },
      },
    )
    expect(order).toEqual(['github'])
  })

  it('a new operator round (sidecar cleared) re-dispatches even when status is available', async () => {
    setup(githubAvailableSources())
    const calls = []
    const result = await redispatchStaleSourceEvidence(
      { featureId: FID, runDir, task: liveTask(['github']), run: {} },
      {
        fetchTree: okFetchTree,
        dispatchFn: async (...args) => { calls.push(args); writeFileSync(args[2], 'ok\n') },
      },
    )
    expect(result).toEqual({ redispatched: ['github'] })
    expect(calls).toHaveLength(1)
  })

  it('frozen-bound does not dispatch jira or github even when unavailable', async () => {
    setup({
      jira: { status: 'unavailable', update_marker: null, artifact_digest: null, failure_reason: 'x' },
      github: { status: 'unavailable', update_marker: null, artifact_digest: null, failure_reason: 'x' },
    })
    let dispatched = false
    const result = await redispatchStaleSourceEvidence(
      { featureId: FID, runDir, task: frozenTask(), run: {} },
      { fetchTree: okFetchTree, dispatchFn: async () => { dispatched = true } },
    )
    expect(result).toEqual({ redispatched: [] })
    expect(dispatched).toBe(false)
  })

  it('frozen-bound + attempted live github refuses in the extra-key mix-in voice', async () => {
    setup(githubAvailableSources())
    await expect(redispatchStaleSourceEvidence(
      { featureId: FID, runDir, task: frozenTask(), run: {} },
      {
        fetchTree: okFetchTree,
        selectSourcesFn: () => ['github'],
        dispatchFn: async () => {},
      },
    )).rejects.toThrow(/bound to frozen evidence; refusing live Jira\/GitHub recapture\. Replay the lock\./)
  })

  it('comprehensive leftover does not dispatch a terminal (available) source', async () => {
    setup({ github: { status: 'available', update_marker: '2026-01-01T00:00:00.000Z', artifact_digest: 'd', failure_reason: null } })
    let dispatched = false
    const result = await redispatchStaleSourceEvidence(
      { featureId: FID, runDir, task: comprehensiveTask(['github']), run: {} },
      { fetchTree: okFetchTree, dispatchFn: async () => { dispatched = true } },
    )
    expect(result).toEqual({ redispatched: [] })
    expect(dispatched).toBe(false)
  })
})
