import { sourceProcedureErrors } from './sourceProcedures.mjs'
import { isDeepStrictEqual } from 'node:util'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { readJson } from '../../../../../lib/json-io.mjs'
import { automationRequirementsPath } from '../contract/paths.mjs'
import { requirementErrors } from '../contract/validateCoverage.mjs'
import { retainedSourceRequirements } from '../inputs/automationRequirements.mjs'
import { sha256 } from '../inputs/planSource.mjs'

export const normalizationDraftPath = runDir => join(runDir, 'context', 'plan_normalization.draft.json')
export const planSourcePath = runDir => join(runDir, 'context', 'plan_source.json')

function referenceErrors(refs, requirements, text) {
  if (!Array.isArray(refs)) return ['normalization source references must be an array']
  const lines = text.split('\n')
  return requirements.flatMap(row => {
    const matches = refs.filter(ref => ref?.requirement_id === row?.id)
    if (!matches.length) return [`source reference missing for ${row?.id}`]
    return matches.flatMap(ref => {
      const valid = Number.isInteger(ref.start_line) && Number.isInteger(ref.end_line)
        && ref.start_line >= 1 && ref.end_line >= ref.start_line && ref.end_line <= lines.length
        && typeof ref.quote === 'string' && ref.quote.trim()
        && lines.slice(ref.start_line - 1, ref.end_line).join('\n').includes(ref.quote)
      return valid ? [] : [`source reference for ${row?.id} does not match frozen plan lines`]
    })
  })
}

function normalizationErrors(normalized, input, text) {
  if (!Array.isArray(normalized?.requirements)) return ['whole-plan normalization requirements are missing']
  const rows = normalized.requirements
  const ids = rows.map(row => row?.id)
  return [
    ...(normalized.plan_sha256 === input.text_sha256 ? [] : ['normalization plan digest does not match frozen source']),
    ...(sha256(Buffer.from(text)) === input.text_sha256 ? [] : ['frozen source text digest changed']),
    ...(new Set(ids).size === ids.length ? [] : ['normalization requirement ids must be unique']),
    ...rows.flatMap(requirementErrors),
    ...referenceErrors(normalized.source_refs, rows, text),
    ...(Array.isArray(normalized.gaps) && normalized.gaps.every(gap => typeof gap === 'string' && gap.trim())
      ? [] : ['normalization gaps must be an array of explicit reasons']),
    ...retainedSourceRequirements(input.enrichment || { requirements: [] }, rows).errors,
  ]
}

function retainedNormalizationErrors(prior, normalized) {
  if (!prior?.plan_sha256) return []
  return prior.requirements.flatMap(row => {
    const next = normalized.requirements.find(item => item.id === row?.id)
    const previousRefs = prior.source_refs.filter(ref => ref.requirement_id === row?.id)
    const nextRefs = normalized.source_refs.filter(ref => ref.requirement_id === row?.id)
    return isDeepStrictEqual(row, next) && isDeepStrictEqual(previousRefs, nextRefs)
      ? [] : [`normalized source requirement ${row?.id} changed; preserve its identity and source content`]
  })
}

function frozenContractErrors(normalized, contract) {
  const rows = normalized.requirements
  if (!rows.length) return ['executable contract requires at least one normalized source requirement']
  const contractRows = Array.isArray(contract?.requirements) ? contract.requirements : []
  const ids = contractRows.map(row => row?.id)
  if (new Set(ids).size !== ids.length) return ['contract requirement ids must be unique in frozen-plan normalization']
  const sourceIds = new Set(rows.map(row => row.id))
  const sourceErrors = rows.flatMap(row => {
    const matches = contractRows.filter(item => item?.id === row.id)
    if (matches.length !== 1) return [`normalized source requirement ${row.id} must match exactly one contract requirement`]
    return isDeepStrictEqual(row, matches[0]) ? []
      : [`contract changed normalized source requirement ${row.id}`]
  })
  const invented = contractRows.filter(row => !sourceIds.has(row?.id) && row?.source_kind !== 'operator_request')
    .map(row => `contract requirement ${row?.id} is absent from frozen normalization; only operator_request supplements are allowed`)
  return [...sourceErrors, ...invented]
}

/** Prepare validated extraction; persistence belongs to successful contract promotion. */
export async function acceptPlanNormalization(runDir, contract) {
  const input = await readJson(planSourcePath(runDir), null)
  if (!input) return { ok: true }
  if (contract?.outcome !== 'planning_gap' && contract?.version !== input.contract_schema_version) {
    return { ok: false, errors: ['plan capability contract version does not match the draft'] }
  }
  if (contract?.outcome !== 'planning_gap' && input.clarification_sha256
    && contract?.clarification_sha256 !== input.clarification_sha256) {
    return { ok: false, errors: ['draft clarification digest does not match verified plan capability'] }
  }
  const normalized = await readJson(normalizationDraftPath(runDir), null).catch(error => {
    if (error instanceof SyntaxError) return null
    throw error
  })
  const text = await readFile(input.text_path, 'utf8')
  const errors = normalizationErrors(normalized, input, text)
  if (errors.length) return { ok: false, errors }
  const prior = await readJson(automationRequirementsPath(runDir), null)
  const changed = retainedNormalizationErrors(prior, normalized)
  if (changed.length) return { ok: false, errors: changed }
  if (contract?.outcome === 'planning_gap') {
    if (!normalized.gaps.length) return { ok: false, errors: ['planning gap requires explicit reasons'] }
    return { ok: false, gap: true, errors: normalized.gaps.map(reason => `Planning gap: ${reason}`) }
  }
  const contractErrors = frozenContractErrors(normalized, contract)
  if (contractErrors.length) return { ok: false, errors: contractErrors }
  const procedures = sourceProcedureErrors(normalized.requirements, contract)
  if (procedures.length) return { ok: false, errors: procedures }
  return { ok: true, source: { ...normalized,
    ...(input.clarification_sha256 ? { clarification_requirements: input.enrichment?.requirements || [] } : {}) } }
}
