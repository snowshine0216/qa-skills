import { digestText } from './parser.mjs'
import { captureCaseDisposition } from '../execution-findings/caseDispositions.mjs'
import { runtimeSecrets } from '../execution-findings/redaction.mjs'

export async function captureEditedPlanExclusions({ runDir, shard, units, secrets }) {
  for (const unit of units.filter((row) => row.excluded)) {
    const recordId = digestText(JSON.stringify(['edited_plan', shard, unit.id, unit.sourceDigest, 'excluded_case'])).slice(0, 24)
    await captureCaseDisposition({ runDir, category: 'excluded_case',
      secrets: [...runtimeSecrets({ runDir }), ...secrets],
      scenario: { id: unit.id, title: unit.title, status: unit.exclusionDisposition,
        setup_steps: unit.setupSteps, checks: unit.checks.map((check) => `Verify: ${check}`) },
      reason: unit.exclusionReason,
      context: { mode: 'edited_plan', source_shard: shard, source_revision: unit.sourceDigest, attempt: 0 },
      details: { record_id: recordId, observation_id: `${recordId}:excluded`,
        expected: unit.checks.join('\n'),
        next_action: `Resolve the operator exclusion for ${unit.title}: ${unit.exclusionReason} Then obtain existing execution authorization before performing the intended setup and checks.`,
      } })
  }
}
