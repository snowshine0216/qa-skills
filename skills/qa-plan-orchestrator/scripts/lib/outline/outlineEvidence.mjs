// I/O: collect the evidence items the outline must place (ADR 0037, #962):
// spine rows, clarification claims, RISK IDs and
// (on simplified, #963) the selected XF patterns. Every source is optional —
// a missing file contributes no items; a corrupt one fails closed.
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expandSpineToLedgerRows } from '../spine/coverageSpine.mjs'
import { claimKeyFor } from '../clarification/identity.mjs'
import { clarificationClaimsPath } from '../clarification/claims.mjs'

async function readJsonIfPresent(path) {
  let text
  try {
    text = await readFile(path, 'utf8')
  } catch (error) {
    if (error?.code === 'ENOENT') return null
    throw error
  }
  try {
    return JSON.parse(text)
  } catch {
    throw new Error(`OUTLINE_EVIDENCE_CORRUPT: ${path} is not valid JSON`)
  }
}

const list = (value) => (Array.isArray(value) ? value : [])

const spineItems = (spine) => expandSpineToLedgerRows(spine ?? {})
  .map((row) => ({ id: `SPINE:${row.id}`, kind: 'spine', text: `${row.kind} row ${row.id}` }))

const riskItems = (brief) => list(brief?.risks)
  .filter((risk) => typeof risk?.id === 'string')
  .map((risk) => ({ id: risk.id, kind: 'risk', text: risk.statement ?? '' }))

const claimItems = (raw) => list(Array.isArray(raw) ? raw : raw?.proposals).map((proposal) => ({
  id: claimKeyFor(proposal), kind: 'claim', text: proposal.question ?? proposal.affected_property ?? '',
}))

export const xfSelectionPath = (runDir, featureId) => join(runDir, 'context', `xf_selection_${featureId}.json`)

const xfItems = (raw) => list(raw?.selected)
  .filter((pattern) => typeof pattern?.id === 'string')
  .map((pattern) => ({ id: `XF:${pattern.id}`, kind: 'xf_pattern', text: pattern.title ?? '' }))

/** Collect every assignable evidence item, de-duplicated by id. */
export async function collectOutlineEvidence({ runDir, featureId, env = {} }) {
  // Operator-requested checks (OP- items) are not collected yet: no phase
  // produces them. Follow-up: capture them from the operator request at
  // phase 0, then add `context/operator_checks_<KEY>.json` here.
  const [spine, brief, claims, xf] = await Promise.all([
    readJsonIfPresent(join(runDir, 'coverage_spine.json')),
    readJsonIfPresent(join(runDir, 'coverage_brief.json')),
    readJsonIfPresent(clarificationClaimsPath(runDir, env)),
    readJsonIfPresent(xfSelectionPath(runDir, featureId)),
  ])
  const items = [...spineItems(spine), ...claimItems(claims), ...riskItems(brief), ...xfItems(xf)]
  const seen = new Set()
  return items.filter((item) => (seen.has(item.id) ? false : seen.add(item.id)))
}
