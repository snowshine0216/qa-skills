import { test, expect } from 'vitest'
import { writeFileSync, unlinkSync } from 'node:fs'
import { join } from 'node:path'
import { installation } from './fixtures/installation.mjs'
import { bundle, review } from './fixtures/fc-input.mjs'
import { api, direct, dispatch } from './fixtures/processes.mjs'
import { retain } from './fixtures/retain.mjs'

const confirmation = 'skills/fix-confirmation/scripts/lib/domains/confirmation/workflow.mjs'
const reviewScript = 'skills/fix-confirmation/scripts/review.mjs'
const recoveryScript = 'skills/fix-confirmation/scripts/recovery.mjs'
//Seven20s publicchildren maximum plus5s headroom.
test('atomic failed intake stays unsaved until original identity export import and fresh continuation', () => {
  const f = installation()
  try {
    const supplied = bundle('installed:atomic-failure')
    const failed = api(f, { module: confirmation, operation: 'runFixConfirmation', input: supplied.input,
      observations: supplied.observations, fault: 'beforeCommit' }, 3)
    expect(failed.save.verified).toBe(false)
    expect(failed.export.disposition).toBe('pending-import')
    const imported = direct(f, recoveryScript, ['import'], { apiVersion: 'q4-workflow/v1', permitted: true, bundle: failed.export })
    expect(imported.save.verified).toBe(true)
    const read = direct(f, reviewScript, ['read', '--id', failed.export.id])
    const resumed = api(f, { module: confirmation, operation: 'runFixConfirmation', observations: supplied.observations,
      input: { apiVersion: 'q4-workflow/v1', permitted: true, actor: 'fixture-operator', sourceKey: 'installed:atomic-resume',
        resume: { workId: read.id, revisionId: read.headRevisionId, digest: read.save.digest } } })
    expect(resumed).toMatchObject({ workId: failed.export.id, verdict: 'confirmed', save: { verified: true } })
    const replay = direct(f, recoveryScript, ['import'], { apiVersion: 'q4-workflow/v1', permitted: true, bundle: failed.export })
    expect(replay.capture.savedContribution).toBe(0)
    retain('atomic-recovery', f, { failed, imported, read, resumed, replay })
  } finally { f.cleanup() }
}, 145000)
//Seven20s publicchildren maximum plus5s headroom.
test('exact review admits bare defer refuses nontext reasons and evidence deletion stales current confirmation', () => {
  const f = installation()
  try {
    const supplied = bundle('installed:evidence-drift'), path = join(f.root, 'artifact.txt')
    writeFileSync(path, 'repro')
    supplied.observations.repro.evidence[0].path = 'artifact.txt'
    const first = dispatch(f, 'fix-confirmation', [], supplied)
    const read = direct(f, reviewScript, ['read', '--id', first.workId, '--evidence-root', f.root])
    const bare = direct(f, reviewScript, ['review', '--evidence-root', f.root], review(read, 'installed:bare-later', 'defer'))
    expect(bare.review.state).toBe('pending')
    const invalid = direct(f, reviewScript, ['review', '--evidence-root', f.root], {
      ...review(bare, 'installed:bad-reason', 'reject'), reason: 3 }, { exit: 1 })
    expect(invalid.error).toBe('INVALID_CONTRACT')
    const accepted = direct(f, reviewScript, ['review', '--evidence-root', f.root], review(bare, 'installed:artifact-accept'))
    expect(accepted.verifiedConfirmation).toBe(true)
    unlinkSync(path)
    const drift = direct(f, reviewScript, ['read', '--id', first.workId, '--evidence-root', f.root])
    expect(drift.verifiedConfirmation).toBe(false)
    expect(drift.integrity.valid).toBe(false)
    retain('evidence-review-drift', f, { supplied, first, read, bare, invalid, accepted, drift })
  } finally { f.cleanup() }
}, 145000)
//Four20s publicchildren maximum plus5s headroom.
test('failed plus blocked remains failed after review and weekly unsupported self-test remains usage error', () => {
  const f = installation()
  try {
    const failed = dispatch(f, 'fix-confirmation', [], bundle('installed:negative', ['fail', 'blocked', 'pass']))
    expect(failed.verdict).toBe('failed')
    const read = direct(f, reviewScript, ['read', '--id', failed.workId])
    const accepted = direct(f, reviewScript, ['review'], review(read, 'installed:negative:review'))
    expect(accepted).toMatchObject({ verdict: 'failed', review: { state: 'accepted' }, verifiedConfirmation: false })
    const unsupported = dispatch(f, 'weekly-alignment', ['--self-test'], undefined, { exit: 1 })
    expect(unsupported.error).toBe('INVALID_USAGE')
    retain('adverse-unsupported', f, { failed, accepted, unsupported })
  } finally { f.cleanup() }
}, 85000)
