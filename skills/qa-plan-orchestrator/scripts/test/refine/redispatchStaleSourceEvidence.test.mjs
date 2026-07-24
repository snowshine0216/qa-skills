// Fix round 1, Finding 1: --refine's evidence-source re-dispatch step. Mirrors
// uxEvidence/refineUxGate.mjs's defaultDispatchRecapture pattern (archive-then-dispatch,
// no try/catch around the dispatch call so OrchestratorSpawnSignal propagates unchanged)
// generalized from figma to any source family evidence_state_<KEY>.json tracks.
import { describe, it, expect, afterEach } from 'vitest'
import { existsSync, mkdtempSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { OrchestratorSpawnSignal } from '../../lib/spawnAgents.mjs'
import { redispatchStaleSourceEvidence } from '../../lib/refine/redispatchStaleSourceEvidence.mjs'

const FID = 'BCIN-1'

function writeEvidenceState(runDir, sources) {
  writeFileSync(
    join(runDir, 'context', `evidence_state_${FID}.json`),
    JSON.stringify({ feature_id: FID, generated_at: '2026-01-01T00:00:00.000Z', sources }, null, 2)
  )
}

describe('redispatchStaleSourceEvidence', () => {
  let runDir
  afterEach(() => {
    if (runDir) { rmSync(runDir, { recursive: true, force: true }); runDir = undefined }
  })

  it('returns {redispatched: []} and never dispatches when evidence_state_<KEY>.json does not exist', async () => {
    runDir = mkdtempSync(join(tmpdir(), 'refine-evidence-redispatch-'))
    mkdirSync(join(runDir, 'context'), { recursive: true })
    let dispatched = false
    const result = await redispatchStaleSourceEvidence(
      { featureId: FID, runDir, task: { requested_source_families: ['github'] }, run: {} },
      { dispatchFn: async () => { dispatched = true } },
    )
    expect(result).toEqual({ redispatched: [] })
    expect(dispatched).toBe(false)
  })

  it('does not dispatch a terminal (available) source', async () => {
    runDir = mkdtempSync(join(tmpdir(), 'refine-evidence-redispatch-'))
    mkdirSync(join(runDir, 'context'), { recursive: true })
    writeEvidenceState(runDir, { github: { status: 'available', update_marker: '2026-01-01T00:00:00.000Z', artifact_digest: 'd', failure_reason: null } })
    let dispatched = false
    const result = await redispatchStaleSourceEvidence(
      { featureId: FID, runDir, task: { requested_source_families: ['github'] }, run: {} },
      { dispatchFn: async () => { dispatched = true } },
    )
    expect(result).toEqual({ redispatched: [] })
    expect(dispatched).toBe(false)
  })

  it('archives the existing artifacts and dispatches a nonterminal (unavailable) source', async () => {
    runDir = mkdtempSync(join(tmpdir(), 'refine-evidence-redispatch-'))
    mkdirSync(join(runDir, 'context'), { recursive: true })
    writeEvidenceState(runDir, { github: { status: 'unavailable', update_marker: null, artifact_digest: null, failure_reason: 'gh auth status failed' } })
    writeFileSync(join(runDir, 'context', `github_diff_${FID}.md`), 'FETCH_FAILED: gh auth status failed')
    writeFileSync(join(runDir, 'context', `github_traceability_${FID}.md`), '## GitHub Traceability\n\n_no matching changes found_')

    let dispatchArgs = null
    const result = await redispatchStaleSourceEvidence(
      { featureId: FID, runDir, task: { requested_source_families: ['github'] }, run: {} },
      { dispatchFn: async (...args) => { dispatchArgs = args } },
    )

    expect(result).toEqual({ redispatched: ['github'] })
    expect(dispatchArgs).not.toBeNull()
    const [agentId, prompt, outputFile] = dispatchArgs
    expect(agentId).toContain('github')
    expect(prompt).toContain('github evidence sub-agent')
    expect(outputFile).toContain(`github_diff_${FID}.md`)

    // Original artifacts are archived (moved out of context/), never deleted.
    expect(existsSync(join(runDir, 'context', `github_diff_${FID}.md`))).toBe(false)
    expect(existsSync(join(runDir, 'context', `github_traceability_${FID}.md`))).toBe(false)
    const rootEntries = readdirSync(runDir)
    expect(rootEntries.some((name) => name.startsWith(`github_diff_${FID}_pre-refine_`))).toBe(true)
    expect(rootEntries.some((name) => name.startsWith(`github_traceability_${FID}_pre-refine_`))).toBe(true)
  })

  it('only redispatches sources present in task.requested_source_families', async () => {
    runDir = mkdtempSync(join(tmpdir(), 'refine-evidence-redispatch-'))
    mkdirSync(join(runDir, 'context'), { recursive: true })
    writeEvidenceState(runDir, { github: { status: 'unavailable', update_marker: null, artifact_digest: null, failure_reason: 'x' } })
    let dispatched = false
    const result = await redispatchStaleSourceEvidence(
      { featureId: FID, runDir, task: { requested_source_families: ['jira'] }, run: {} },
      { dispatchFn: async () => { dispatched = true } },
    )
    expect(result).toEqual({ redispatched: [] })
    expect(dispatched).toBe(false)
  })

  it('propagates OrchestratorSpawnSignal from the dispatch uncaught (SIGNAL PROTOCOL)', async () => {
    runDir = mkdtempSync(join(tmpdir(), 'refine-evidence-redispatch-'))
    mkdirSync(join(runDir, 'context'), { recursive: true })
    writeEvidenceState(runDir, { github: { status: 'pre_implementation', update_marker: null, artifact_digest: null, failure_reason: null } })
    await expect(redispatchStaleSourceEvidence(
      { featureId: FID, runDir, task: { requested_source_families: ['github'] }, run: {} },
      { dispatchFn: async () => { throw new OrchestratorSpawnSignal('/x/.orch-refine-evidence-manifest.json') } },
    )).rejects.toBeInstanceOf(OrchestratorSpawnSignal)
  })

  // The loop-termination case: on --resume, the fresh artifact (written by the just-
  // completed subagent) already carries a terminal Evidence-Status marker, but
  // evidence_state_<KEY>.json still shows the OLD nonterminal status from before dispatch
  // — reconciliation must run FIRST so the freshly-terminal source is not re-flagged and
  // re-dispatched forever.
  it('reconciles from a freshly-landed artifact before deciding staleness, so a resumed source is not re-dispatched', async () => {
    runDir = mkdtempSync(join(tmpdir(), 'refine-evidence-redispatch-'))
    mkdirSync(join(runDir, 'context'), { recursive: true })
    writeEvidenceState(runDir, { github: { status: 'unavailable', update_marker: null, artifact_digest: null, failure_reason: 'gh auth status failed' } })
    writeFileSync(join(runDir, 'context', `github_diff_${FID}.md`), 'Evidence-Status: available\n\nFound PR-9001.')
    writeFileSync(join(runDir, 'context', `github_traceability_${FID}.md`), '## GitHub Traceability\n\n| PR-9001 | pull_request | ...')

    let dispatched = false
    const result = await redispatchStaleSourceEvidence(
      { featureId: FID, runDir, task: { requested_source_families: ['github'] }, run: {} },
      { dispatchFn: async () => { dispatched = true } },
    )

    expect(result).toEqual({ redispatched: [] })
    expect(dispatched).toBe(false)
    const evidenceState = JSON.parse(readFileSync(join(runDir, 'context', `evidence_state_${FID}.json`), 'utf8'))
    expect(evidenceState.sources.github.status).toBe('available')
    // The artifact that terminated the loop is left in place, not archived.
    expect(existsSync(join(runDir, 'context', `github_diff_${FID}.md`))).toBe(true)
  })
})
