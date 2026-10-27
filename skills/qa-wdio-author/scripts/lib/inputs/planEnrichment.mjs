import { readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { CONTRACT_SCHEMA_VERSION_V2, CONTRACT_SCHEMA_VERSION_V3 } from '../contract/schema.mjs'
import { requirementErrors } from '../contract/validateCoverage.mjs'
import { requirementsFromQpoSidecar } from './automationRequirements.mjs'
import { consumeAdjacentClarification } from './clarificationClosure.mjs'

async function optionalJson(path) {
  try { return JSON.parse(await readFile(path, 'utf8')) }
  catch { return null }
}

/** Metadata is optional enrichment of the whole plan, never an intake gate. */
export async function planEnrichment(path, text, { originalMatchesText }) {
  const generic = { contract_schema_version: CONTRACT_SCHEMA_VERSION_V2, enrichment: null }
  if (!originalMatchesText) return generic
  const sidecar = await optionalJson(join(dirname(path), 'qa_automation_requirements.json'))
  const parsed = requirementsFromQpoSidecar(sidecar, { planText: text })
  if (!parsed.ok) return generic
  const rows = parsed.requirements.map(row => ({ ...row,
    steps: row.steps.map(({ action, expected }) => ({ action, expected })) }))
  if (rows.flatMap(requirementErrors).length) return generic
  const closure = await consumeAdjacentClarification({ qaPlanPath: path, planText: text, sidecar, env: {} })
  return {
    contract_schema_version: closure.closure ? CONTRACT_SCHEMA_VERSION_V3 : CONTRACT_SCHEMA_VERSION_V2,
    enrichment: { requirements: parsed.requirements },
    ...(closure.closure ? { clarification_sha256: closure.closure.clarification_sha256 } : {}),
  }
}
