import { join, relative } from 'node:path'
import { PHASE_ORDER } from '../../../../scripts/lib/workflowState/phaseOrder.mjs'

export const QPO_PHASE_ROWS = Object.freeze(['phase_0_runtime_setup', 'phase_0_5_ux_preflight', 'phase_1_evidence_gathering', 'phase_2_artifact_index', 'phase_2_5_coverage_spine', 'phase_3_coverage_mapping', 'phase_4a_subcategory_draft', 'phase_4c_compress', 'phase_4b_top_category_draft', 'phase_4_5_xf_audit', 'phase_5a_review_refactor', 'phase_5b_checkpoint_refactor', 'phase_6_quality_refactor', 'phase_7_finalization'])
const same = (left, right) => ['campaign', 'case_id', 'lane', 'trial', 'attempt'].every(key => left?.[key] === right?.[key])
const digest = value => typeof value === 'string' && /^[0-9a-f]{64}$/.test(value)
const failure = message => { throw new Error(`QPO_RUN_BINDING: ${message}`) }
const freeze = value => { if (value && typeof value === 'object' && !Object.isFrozen(value)) { Object.values(value).forEach(freeze); Object.freeze(value) } return value }
const immutable = value => freeze(structuredClone(value))
const terminal = (record, identity) => record?.canonical === true && record?.terminal === true && same(record.identity, identity)
const phaseRows = rows => Array.isArray(rows) && rows.length === 14 && rows.every((row, index) => row?.phase === QPO_PHASE_ROWS[index] && row.status === 'terminal')
const safe = value => typeof value === 'string' && value.length > 0 && !value.includes('/') && !value.includes('\\') && value !== '.' && value !== '..'
const validIdentity = identity => safe(identity?.campaign) && safe(identity?.case_id) && safe(identity?.lane) && Number.isInteger(identity?.trial) && identity.trial > 0 && Number.isInteger(identity?.attempt) && identity.attempt > 0
const contained = (root, path) => { const rel = relative(root, path); return rel !== '' && !rel.startsWith('..') && !rel.includes('..\\') }
const archiveReceipt = (value, source, destination) => value?.source === source.path && value.destination === destination && value.source_digest === source.digest && value.destination_digest === source.digest && value.created === true && value.no_replace === true && digest(source.digest)

export const matchesProductionPhaseOrder = order => Array.isArray(order) && order.length === QPO_PHASE_ROWS.length && order.every((phase, index) => phase === QPO_PHASE_ROWS[index])

export const campaignOrderPreservedIn = order => {
  if (!Array.isArray(order)) return false
  return QPO_PHASE_ROWS.reduce((start, phase) => {
    if (start < 0) return -1
    const at = order.indexOf(phase, start)
    return at === -1 ? -1 : at + 1
  }, 0) >= 0
}

export const createQpoRunBinding = ({ readCanonicalDiscovery, realpath, archiveChildReceiptsNoReplace, archiveKnowledgeDiffNoReplace }) => {
  if (![readCanonicalDiscovery, realpath, archiveChildReceiptsNoReplace, archiveKnowledgeDiffNoReplace].every(fn => typeof fn === 'function')) failure('trusted discovery, canonical path, and archive boundaries are required')
  const bind = async ({ identity, archiveRoot }) => {
    if (!campaignOrderPreservedIn(PHASE_ORDER)) failure('production phase order no longer matches campaign contract')
    if (!validIdentity(identity) || typeof archiveRoot !== 'string' || !archiveRoot.startsWith('/')) failure('complete identity and absolute archive root are required')
    const state = await readCanonicalDiscovery(identity)
    const candidates = state?.complete === true && Array.isArray(state.candidates) ? state.candidates.filter(row => row?.canonical === true && row?.terminal === true) : []
    if (candidates.length !== 1 || candidates[0].run_id !== state.canonical_run_id || candidates[0].run_dir !== state.canonical_run_dir) failure('discovery must prove exactly one canonical terminal candidate')
    const runDir = await realpath(state.canonical_run_dir)
    const sources = [state.childReceiptSource, state.knowledgeDiffSource]
    const canonicalSources = await Promise.all(sources.map(async source => ({ ...source, path: await realpath(source?.path) })))
    if (!terminal(state?.task, identity) || !terminal(state?.run, identity) || !phaseRows(state?.trace) || state?.hook?.phase !== 'phase7' || state.hook.status !== 'terminal' || canonicalSources.some(source => !digest(source.digest) || !contained(runDir, source.path))) failure('canonical QPO records or archive sources are invalid')
    const root = join(archiveRoot, identity.campaign, identity.case_id, identity.lane, `trial-${identity.trial}`, `attempt-${identity.attempt}`)
    const childDestination = join(root, 'child-receipts.tar')
    const diffDestination = join(root, 'knowledge.diff')
    const child = await archiveChildReceiptsNoReplace({ source: canonicalSources[0], destination: childDestination, identity: immutable(identity) })
    const diff = await archiveKnowledgeDiffNoReplace({ source: canonicalSources[1], destination: diffDestination, identity: immutable(identity) })
    if (!archiveReceipt(child, canonicalSources[0], childDestination) || !archiveReceipt(diff, canonicalSources[1], diffDestination)) failure('archive receipts must prove source/destination digest equality and no-replace creation')
    return immutable({ ok: true, identity, sources: { child_receipts: canonicalSources[0], knowledge_diff: canonicalSources[1] }, archives: { child_receipts: child, knowledge_diff: diff } })
  }
  return Object.freeze({ bind })
}
