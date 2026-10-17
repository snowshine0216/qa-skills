import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { applyXfAudit } from '../../../lib/xfAudit/xfAuditTransformer.mjs'
import { CANONICAL_TOP_LAYERS } from '../../../lib/layeringContracts/canonicalLayeringConstants.mjs'
import { technicalOccupancyFixture, writeProjectionPacket } from '../../spineEvidence/fixtures/projectionFixture.mjs'

export async function reconciledProjection(runDir, fixture = technicalOccupancyFixture()) {
  const packet = await writeProjectionPacket(runDir, { fixture })
  const audit = { schema_version: 1, feature_key: 'FIX-1', reservoir_size: 1, verdicts: [{
    pattern_id: 'xf_copy', verdict: 'OVERRIDDEN_BY_REVIEW', target_category: CANONICAL_TOP_LAYERS[0],
    reason: 'No surviving injected scenario.', scenarios: [],
  }] }
  const transformed = applyXfAudit({ auditJson: audit, priorAuditJson: audit,
    reservoir: [{ pattern_id: 'xf_copy', status: 'published' }], draftMarkdown: packet.planText,
    now: new Date('2026-10-17T00:00:00Z') })
  if (transformed.errors.length) throw new Error(transformed.errors.join('; '))
  const planText = transformed.appendsToDraft[0].content
  const draftPath = join(runDir, 'qa_plan_phase5b_r1.md')
  const reconciledDraftPath = join(runDir, 'qa_plan_phase5b_r1_reconciled.md')
  await writeFile(draftPath, packet.planText)
  await writeFile(reconciledDraftPath, planText)
  return { packet, planText, args: { featureId: 'FIX-1', runDir, draftPath, reconciledDraftPath,
    state: { task: { feature_id: 'FIX-1' } } } }
}

export const writeAdmission = (runDir, name, value) => writeFile(join(runDir, name), JSON.stringify(value))
