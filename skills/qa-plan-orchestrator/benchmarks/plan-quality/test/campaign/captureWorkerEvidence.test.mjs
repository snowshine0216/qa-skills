import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { renderCaptureWorkerEvidence } from '../../scripts/render-capture-worker-evidence.mjs'

const dirs = []
afterEach(async () => Promise.all(dirs.splice(0).map(path => rm(path, { recursive: true, force: true }))))

describe('capture worker review evidence', () => {
  it('observes deterministic E1-E4 fixture executions through production validators', async () => {
    const outputDir = await mkdtemp(join(tmpdir(), 'capture-evidence-')); dirs.push(outputDir)
    const first = await renderCaptureWorkerEvidence({ outputDir })
    const second = await renderCaptureWorkerEvidence({ outputDir })

    expect(first).toEqual(second)
    expect(first.e1.families).toHaveLength(11)
    expect(first.e1.families.map(row => row.family)).toEqual(expect.arrayContaining(['jira_catalog', 'input_lock']))
    expect(first.e1.families.every(row => row.standard_receipt && row.output_attestation && row.persisted_pin)).toBe(true)

    const negatives = Object.fromEntries(first.e2.negatives.map(row => [row.name, row]))
    expect(Object.keys(negatives)).toEqual(expect.arrayContaining(['truncated-jira', 'incomplete-github', 'missing-design-views', 'research-failure', 'forged-dependency', 'relay-tamper', 'coherent-relay-rewrite', 'pin-tamper', 'existing-output']))
    expect(Object.values(negatives).every(row => row.rejected && row.publication_blocked)).toBe(true)
    expect(negatives['truncated-jira'].message).toMatch(/complete terminal page ledger|non-truncated/)
    expect(negatives['coherent-relay-rewrite'].message).toMatch(/persisted preparation metadata/)
    expect(first.e2.input_lock_worker_completed).toBe(true)
    expect(first.e2.knowledge_tamper).toEqual({ run_rejected: true, fresh_attempt_materialization_rejected: true, lane_validated_before_tamper: true, publication_blocked: true, exact_snapshot_rejected: true })

    expect(first.e3).toMatchObject({ first_family: 'jira_catalog', next_family: 'github_eligible_capture', advanced_exactly_one: true, trials_absent: true, attempt_receipts_absent: true })
    expect(first.e3.live_boundary_counters).toEqual({ jira: 0, github: 0, confluence: 0, figma: 0, research: 0 })

    expect(first.e4).toMatchObject({ canonical_input_lock_valid: true, materialization_valid: true, exact_snapshot_valid: true, materialized_receipt_target_valid: true })
    expect(first.e4.trials.map(row => row.trial)).toEqual([1, 2, 3])
    expect(first.e4.parent_receipts).toEqual({ run_accepted: true, resume_accepted: true, foreign_trial_rejected: true, foreign_attempt_rejected: true })
    await Promise.all(['relay-contract-matrix.md', 'fail-closed-dossier.md', 'production-safety.md', 'trial-attempt-provenance.md'].map(name => expect(readFile(join(outputDir, name), 'utf8')).resolves.toContain('# E')))
  })
})
