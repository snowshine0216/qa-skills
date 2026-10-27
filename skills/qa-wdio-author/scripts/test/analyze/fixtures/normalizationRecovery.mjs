import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { writeJsonAtomic } from '../../../../../../lib/json-io.mjs'
import { consumePlanSource } from '../../../lib/inputs/planSource.mjs'
import { normalizationDraftPath } from '../../../lib/analyze/planNormalization.mjs'
import { contractDraftPath } from '../../../lib/contract/paths.mjs'
import { loadContractFixture } from '../../contract/loadFixture.mjs'
import { buildClarificationClosure } from '../../../../../qa-plan-orchestrator/scripts/lib/clarification/closure.mjs'
import { planSha256 } from '../../../../../qa-plan-orchestrator/scripts/lib/automationRequirements/schema.mjs'

async function verifiedMetadata(dir, text) {
  const sidecar = JSON.parse(await readFile(new URL('../../inputs/fixtures/qpo-sidecar-mixed.json', import.meta.url)))
  sidecar.plan_sha256 = planSha256(text)
  sidecar.requirements[0].steps[0].claim_keys = ['clk_widget_1']
  await writeJsonAtomic(join(dir, 'qa_automation_requirements.json'), sidecar)
  await writeJsonAtomic(join(dir, 'qa_clarification_closure.json'), buildClarificationClosure({
    featureId: 'FEAT-1', planSha256: planSha256(text), claims: [], now: '2026-09-03T12:00:00Z',
  }))
}

export async function normalizationFixture(dir, { verified = false } = {}) {
  const contract = structuredClone(loadContractFixture(verified ? 'v3-actionable' : 'v2-actionable'))
  if (!verified) contract.requirements[0].source_kind = 'plan'
  const row = contract.requirements[0]
  const text = `${row.title}\n${row.steps[0].action}\n${row.steps[0].expected}\nCorrected source title\n`
  const path = join(dir, 'original.md')
  await writeFile(path, text)
  if (verified) await verifiedMetadata(dir, text)
  const source = await consumePlanSource({ task: {}, path, runDir: dir })
  if (source.errors.length) throw new Error(source.errors.join('\n'))
  return {
    runDir: dir, feature: verified ? 'FEAT-1' : 'BCIN-9122', contract, input: source.input,
    normalized: {
      plan_sha256: source.input.text_sha256, requirements: contract.requirements,
      source_refs: [{ requirement_id: row.id, start_line: 1, end_line: 3, quote: text.split('\n').slice(0, 3).join('\n') }],
      gaps: [],
    },
  }
}

export async function writeNormalizationDraft(fixture, contract = fixture.contract, normalized = fixture.normalized) {
  await writeJsonAtomic(normalizationDraftPath(fixture.runDir), normalized)
  await writeJsonAtomic(contractDraftPath(fixture.runDir), contract)
}

export function correctedExtraction(fixture) {
  const requirements = fixture.contract.requirements.map(row => ({ ...row, title: 'Corrected source title' }))
  return {
    contract: { ...fixture.contract, requirements },
    normalized: { ...fixture.normalized, requirements,
      source_refs: [{ requirement_id: requirements[0].id, start_line: 4, end_line: 4, quote: 'Corrected source title' }] },
  }
}

export function additionalRequirement(fixture) {
  const added = { ...fixture.contract.requirements[0], id: 'operator-request-05' }
  const requirements = [...fixture.contract.requirements, added]
  return {
    contract: { ...fixture.contract, requirements, coverage_map: [...fixture.contract.coverage_map, {
      requirement_id: added.id, disposition: 'deferred', case_ids: [], evidence_refs: [],
      rationale: 'No deterministic fixture is available yet.',
    }] },
    normalized: { ...fixture.normalized, requirements,
      source_refs: [...fixture.normalized.source_refs, { ...fixture.normalized.source_refs[0], requirement_id: added.id }] },
  }
}
