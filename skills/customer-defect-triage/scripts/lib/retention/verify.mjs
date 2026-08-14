import { join } from 'node:path'
import { required } from '../stage4/options.mjs'
import { loadJson, writeJson } from '../stage4/persist.mjs'
import { gateResult } from '../stage4/result.mjs'
import { applyRetention } from './apply.mjs'
import { appendDeletionManifest, countDeletedContentLeaks } from './deletion-manifest.mjs'
import { hasActiveHold, isHoldClass } from './eligibility.mjs'
import { RETENTION_HORIZONS } from './policy.mjs'

const VERIFICATION_SCHEMA = 'customer-defect-triage/retention-verification/v1'

const outcomeOf = (id, applied) => {
  if ((applied.quarantined ?? []).some((row) => row.id === id)) return 'quarantine'
  if ((applied.eligible ?? []).some((row) => row.id === id)) return 'delete'
  return 'keep'
}

const extraDiskDeletes = (fixture, applied) => {
  if (!(fixture.diskPressure === true || fixture.diskPressure?.active === true)) return 0
  const baseline = applyRetention({
    artifacts: fixture.artifacts,
    holds: fixture.holds,
    now: fixture.now,
    diskPressure: false,
  })
  return applied.eligible.filter((row) => !baseline.eligible.some((item) => item.id === row.id)).length
}

export const evaluateRetentionVerification = (fixture, applied) => {
  const artifacts = fixture.artifacts ?? []
  const eligible = applied.eligible ?? []
  const retentionPolicyMismatchCount = artifacts
    .filter((artifact) => artifact.expected && outcomeOf(artifact.id, applied) !== artifact.expected)
    .length
  const unresolvedHoldDeletionCount = eligible
    .filter((artifact) => isHoldClass(artifact) || hasActiveHold(artifact, fixture.holds))
    .length
  const deletedContentLeakCount = countDeletedContentLeaks([
    ...(fixture.deletionManifests ?? []),
    applied.manifest,
  ].filter(Boolean))
  const diskPolicyShorteningCount = extraDiskDeletes(fixture, applied)
    + (applied.policyShortened ? 1 : 0)
    + (applied.retentionHorizons === RETENTION_HORIZONS ? 0 : 1)
  return {
    retentionPolicyMismatchCount,
    unresolvedHoldDeletionCount,
    deletedContentLeakCount,
    diskPolicyShorteningCount,
  }
}

export const runVerifyRetention = async (args, runtime) => {
  const options = required(args, ['--fixture', '--output-dir'],
    'verify-retention requires --fixture <path> --output-dir <dir>')
  const fixture = await loadJson(runtime, options['--fixture'], 'Fixture')
  const applied = applyRetention({
    artifacts: fixture.artifacts,
    holds: fixture.holds,
    now: fixture.now,
    diskPressure: fixture.diskPressure,
  })
  await appendDeletionManifest(join(options['--output-dir'], 'deletion-manifest.jsonl'), applied.manifest)
  const counts = evaluateRetentionVerification(fixture, applied)
  const residualFindingCount = counts.retentionPolicyMismatchCount
    + counts.unresolvedHoldDeletionCount
    + counts.deletedContentLeakCount
    + counts.diskPolicyShorteningCount
  const document = gateResult(
    runtime.currentCommit(), runtime.currentTree(), VERIFICATION_SCHEMA, {
      status: residualFindingCount === 0 ? 'green' : 'red',
      residualFindingCount,
      metrics: {
        artifactCount: (fixture.artifacts ?? []).length,
        keptCount: applied.kept.length,
        deletedCount: applied.eligible.length,
        quarantinedCount: applied.quarantined.length,
      },
      ...counts,
      retentionHorizons: RETENTION_HORIZONS,
    },
  )
  const path = join(options['--output-dir'], 'result.json')
  await writeJson(path, document)
  if (document.status !== 'green') throw new Error('retention verification is not green')
  return { path, document }
}
