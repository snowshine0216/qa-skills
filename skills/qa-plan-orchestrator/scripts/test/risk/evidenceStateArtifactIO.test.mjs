// Fix round 1, Finding 2: I/O edge that reconciles ONE source family's
// evidence_state_<KEY>.json entry against its on-disk phase-1 artifact — shared by
// postValidatePhase1.mjs (the original phase-1 dispatch, the primary seam) and
// refine/redispatchStaleSourceEvidence.mjs (Finding 1's --refine re-dispatch leg, per
// task-2-report.md's own fallback note: "implement as a pure function + call from the
// refine evidence scan too").
import { describe, it, expect, afterEach } from 'vitest'
import { createHash } from 'node:crypto'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { reconcileEvidenceStateFromArtifact } from '../../lib/risk/evidenceStateArtifactIO.mjs'

describe('reconcileEvidenceStateFromArtifact', () => {
  let runDir
  afterEach(() => {
    if (runDir) { rmSync(runDir, { recursive: true, force: true }); runDir = undefined }
  })

  it('reconciles the github entry from the on-disk diff artifact and writes the digest + marker', async () => {
    runDir = mkdtempSync(join(tmpdir(), 'evidence-state-io-'))
    mkdirSync(join(runDir, 'context'), { recursive: true })
    const featureId = 'BCIN-1'
    writeFileSync(
      join(runDir, 'context', `evidence_state_${featureId}.json`),
      JSON.stringify({
        feature_id: featureId,
        generated_at: '2026-01-01T00:00:00.000Z',
        sources: { github: { status: 'available', cutoff: '2026-01-01T00:00:00.000Z', update_marker: null, artifact_digest: null, failure_reason: null } },
      }, null, 2)
    )
    const artifactText = 'Evidence-Status: legitimately_empty\n\nNo matches for BCIN-1.'
    writeFileSync(join(runDir, 'context', `github_diff_${featureId}.md`), artifactText)

    const result = await reconcileEvidenceStateFromArtifact({ runDir, featureId, sourceFamily: 'github' })

    expect(result.status).toBe('legitimately_empty')
    expect(result.artifact_digest).toBe(createHash('sha256').update(artifactText).digest('hex'))
    expect(typeof result.update_marker).toBe('string')

    const onDisk = JSON.parse(readFileSync(join(runDir, 'context', `evidence_state_${featureId}.json`), 'utf8'))
    expect(onDisk.sources.github.status).toBe('legitimately_empty')
    expect(onDisk.sources.jira).toBeUndefined()
  })

  it('returns null and writes nothing when the source family has no marker-bearing artifact contract (e.g. jira)', async () => {
    runDir = mkdtempSync(join(tmpdir(), 'evidence-state-io-'))
    mkdirSync(join(runDir, 'context'), { recursive: true })
    const result = await reconcileEvidenceStateFromArtifact({ runDir, featureId: 'BCIN-2', sourceFamily: 'jira' })
    expect(result).toBeNull()
  })

  it('returns null when the github artifact has not been written yet (nothing to reconcile from)', async () => {
    runDir = mkdtempSync(join(tmpdir(), 'evidence-state-io-'))
    mkdirSync(join(runDir, 'context'), { recursive: true })
    const result = await reconcileEvidenceStateFromArtifact({ runDir, featureId: 'BCIN-3', sourceFamily: 'github' })
    expect(result).toBeNull()
  })

  it('defaults a missing evidence_state_<KEY>.json to an empty sources map rather than throwing', async () => {
    runDir = mkdtempSync(join(tmpdir(), 'evidence-state-io-'))
    mkdirSync(join(runDir, 'context'), { recursive: true })
    const featureId = 'BCIN-4'
    writeFileSync(join(runDir, 'context', `github_diff_${featureId}.md`), 'Evidence-Status: available\n\nfound PR-1')

    const result = await reconcileEvidenceStateFromArtifact({ runDir, featureId, sourceFamily: 'github' })
    expect(result.status).toBe('available')
    const onDisk = JSON.parse(readFileSync(join(runDir, 'context', `evidence_state_${featureId}.json`), 'utf8'))
    expect(onDisk.feature_id).toBe(featureId)
    expect(onDisk.sources.github.status).toBe('available')
  })
})
