import { appendFile, lstat, mkdir, readFile } from 'node:fs/promises'
import { dirname, isAbsolute, join, normalize, parse } from 'node:path'
import { canonicalLeanJson, sha256Bytes } from '../../../../../lib/canonical-json.mjs'
import { readJson, writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { readStageDispatches } from '../dispatch-control/stageDispatchLedger.mjs'
import { validateDispatchIdentity } from '../dispatch-control/dispatchAttemptIdentity.mjs'
import { readEvents } from '../unit-commit/eventsLogger.mjs'
import { validateActionBudgetState } from '../run-reporting/usageTiming.mjs'
const SAFE_ID = /^[A-Za-z0-9][A-Za-z0-9._-]*$/, SAFE_SESSION = /^[A-Za-z0-9][A-Za-z0-9_-]*$/, present = (value) => typeof value === 'string' && value.length > 0
const fail = (detail) => Object.assign(new Error(`ACTION_GATEWAY_AUTHORITY_MISMATCH: ${detail}`), { code: 'ACTION_GATEWAY_AUTHORITY_MISMATCH' }), absentAuthority = () => null, authorityBody = (authority) => { const { authority_digest: _digest, ...body } = authority ?? {}; return body }
export function validateAuxiliaryBrowserAuthority(authority) {
  const body = authorityBody(authority)
  const valid = body.schema_version === 'qbt-action-browser-authority/v1'
    && present(body.run_id) && SAFE_ID.test(body.aux_id)
    && Number.isInteger(body.generation) && body.generation >= 1 && body.executable === 'playwright-cli' && SAFE_SESSION.test(body.session)
    && isAbsolute(body.session_owner_dir) && normalize(body.session_owner_dir) === body.session_owner_dir
    && parse(body.session_owner_dir).root !== body.session_owner_dir && /^[a-f0-9]{64}$/.test(body.dispatch_digest ?? '')
    && authority.authority_digest === sha256Bytes(canonicalLeanJson(body))
  if (!valid) throw fail('browser authority is not trusted')
  return authority }
export async function deriveAuxiliaryBrowserAuthority(runDir, auxId, generation) {
  const [run, dispatches] = await Promise.all([readJson(join(runDir, 'run.json'), null),
    readStageDispatches(runDir, 'execution')])
  const matches = dispatches.filter((row) => row.unit_kind === 'auxiliary'
    && row.unit_id === auxId && row.generation === generation)
  let identity
  try { identity = validateDispatchIdentity(matches[0]?.dispatch_identity) }
  catch { throw fail('booked dispatch identity is invalid') }
  if (matches.length !== 1 || !present(run?.run_id)) throw fail('exact run and dispatch booking are required')
  const body = { schema_version: 'qbt-action-browser-authority/v1', run_id: run.run_id, aux_id: auxId, generation,
    executable: 'playwright-cli', session: matches[0].session,
    session_owner_dir: matches[0].session_owner_dir, dispatch_digest: identity.dispatch_digest }
  return validateAuxiliaryBrowserAuthority({ ...body, authority_digest: sha256Bytes(canonicalLeanJson(body)) }) }
async function readExactActionBudget(runDir, auxId, generation) {
  const state = validateActionBudgetState(await readJson(join(runDir,
    'exploration', 'action-budgets', `${auxId}-${generation}.json`), null))
  if (state.browser_binding_state !== 'bound') return state
  const stored = validateAuxiliaryBrowserAuthority(state.browser_authority)
  const expected = await deriveAuxiliaryBrowserAuthority(runDir, auxId, generation)
  if (canonicalLeanJson(stored) !== canonicalLeanJson(expected)) throw fail(
    'stored browser authority differs from run booking')
  return state }
export async function collectAuxiliaryUsage(runDir, result) {
  const path = join(runDir, 'control', 'auxiliary_usage.jsonl')
  await mkdir(dirname(path), { recursive: true })
  const record = { schema_version: 'qbt-auxiliary-usage/v1', aux_id: result.aux_id,
    generation: result.generation, active_seconds: result.active_seconds, usage: result.usage }
  const existing = await readFile(path, 'utf8').catch((error) => { if (error.code === 'ENOENT') return ''; throw error })
  await writeJsonAtomic(join(runDir, 'auxiliary', result.aux_id, 'attempts',
    String(result.generation), 'usage_record.json'), record)
  const duplicate = existing.split('\n').filter(Boolean).map(JSON.parse)
    .some((entry) => entry.aux_id === result.aux_id && entry.generation === result.generation)
  if (duplicate) return record
  await appendFile(path, canonicalLeanJson(record), 'utf8')
  return record }
const actionReceiptRef = (auxId, generation, sequence) => `auxiliary/${auxId}/attempts/${generation}/actions/action-${sequence}.json.route-receipt.json`
export async function readExplorationCancellationAuthority(runDir, result) {
  if (result?.outcome !== 'cancelled') return null
  try {
    const [dispatches, events, manifest] = await Promise.all([readStageDispatches(runDir, 'execution'), readEvents(runDir),
      readJson(join(runDir, 'auxiliary', result.aux_id, 'manifest.json'), null)])
    const records = dispatches.filter((row) => row.unit_kind === 'auxiliary' && row.unit_id === result.aux_id && row.generation === result.generation)
    const starts = events.filter((event) => event.kind === 'object_start' && event.unit_kind === 'auxiliary' && event.object_name === result.aux_id && event.attempt === result.generation)
    if (records.length !== 1 || starts.length !== 1) return null
    const record = records[0], { inspectExistingTerminationFence } = await import('../dispatch-control/terminationFence.mjs'), termination = await inspectExistingTerminationFence({ runDir, record, requestedAt: result.finished_at })
    const observation = { kind: 'confirmed_termination', dispatch_digest: termination?.identity?.dispatch_digest, request_digest: termination?.request?.termination_request_digest,
      receipt_digest: termination?.confirmation?.receipt_digest, outcome: 'terminated', completed_at: termination?.confirmation?.terminated_at }
    const prefix = `auxiliary/${result.aux_id}/attempts/${result.generation}/evidence/termination/`, refs = ['runtime-binding.json', 'termination-request.json', 'termination-receipt.json'].map((name) => `${prefix}${name}`)
    const snapshots = await Promise.all(refs.map((ref) => readJson(join(runDir, ref), null)))
    const budget = await readExactActionBudget(runDir, result.aux_id, result.generation), actionRefs = (budget?.permits ?? []).map((permit) => actionReceiptRef(result.aux_id, result.generation, permit.sequence))
    const evidenceExact = canonicalLeanJson(snapshots[0]) === canonicalLeanJson(termination?.binding) && canonicalLeanJson(snapshots[1]) === canonicalLeanJson(termination?.request?.request)
      && sha256Bytes(canonicalLeanJson(snapshots[2])) === termination?.confirmation?.receipt_digest
    const frozen = manifest?.subtype === 'exploration' && manifest.run_id === result.run_id && manifest.aux_id === result.aux_id && manifest.proposal_digest === result.proposal_digest
      && manifest.source_fingerprint === result.source_fingerprint && manifest.reset_epoch === result.reset_epoch
      && canonicalLeanJson(manifest.scope) === canonicalLeanJson(result.scope)
    const allowed = ['schema_version', 'run_id', 'aux_id', 'generation', 'proposal_digest', 'source_fingerprint', 'scope', 'reset_epoch', 'outcome', 'observations', 'evidence_refs', 'started_at', 'finished_at', 'active_seconds', 'active_seconds_provenance', 'usage', 'usage_provenance', 'planned_credit', 'action_receipt_refs']
    const shape = canonicalLeanJson(Object.keys(result).toSorted()) === canonicalLeanJson(allowed.toSorted()) && result.schema_version === 'qbt-auxiliary-result/v1' && result.active_seconds === null && result.active_seconds_provenance === 'unavailable'
      && result.usage === null && result.usage_provenance === 'unavailable' && result.planned_credit === false && canonicalLeanJson(result.action_receipt_refs) === canonicalLeanJson(actionRefs)
    const exact = shape && frozen && termination?.status === 'confirmed' && starts[0].stage === record.stage && starts[0].output_path === record.output_path && result.started_at === starts[0].timestamp
      && result.finished_at === termination.confirmation.terminated_at && canonicalLeanJson(result.observations) === canonicalLeanJson([observation])
      && canonicalLeanJson(result.evidence_refs) === canonicalLeanJson(refs) && evidenceExact
    return exact ? Object.freeze({ record, termination }) : null
  } catch { return absentAuthority() }
}
async function exactRouteReceipt(runDir, auxId, generation, permit) {
  const ref = actionReceiptRef(auxId, generation, permit.sequence)
  const receiptPath = join(runDir, ref), argvPath = receiptPath.replace(/\.route-receipt\.json$/, '')
  try {
    const claimPath = `${argvPath}.route-claim.json`
    const [receipt, claim, bytes, info] = await Promise.all([readJson(receiptPath, null),
      readJson(claimPath, null), readFile(argvPath, 'utf8'), lstat(receiptPath)])
    const common = info.isFile() && !info.isSymbolicLink()
      && receipt?.aux_id === auxId && receipt.generation === generation
      && receipt.permit_sequence === permit.sequence && receipt.action_sequence === permit.sequence
      && claim?.schema_version === 'qbt-exploration-action-route-claim/v1' && claim.aux_id === auxId
      && claim.generation === generation && claim.action_sequence === permit.sequence && receipt.argv_path === argvPath && claim.argv_path === argvPath
      && receipt.argv_sha256 === sha256Bytes(bytes) && claim.argv_sha256 === receipt.argv_sha256
    if (!common) return null
    if (receipt.schema_version === 'qbt-exploration-action-route-receipt/v1') {
      return permit.route_claim_digest === undefined && receipt.status === 'completed' ? 'succeeded' : null
    }
    const { permit_outcome_digest: _digest, ...permitBody } = permit
    const permitExact = permit.permit_outcome_digest === sha256Bytes(canonicalLeanJson(permitBody))
      && receipt.route_claim_digest === sha256Bytes(canonicalLeanJson(claim))
      && receipt.route_claim_digest === permit.route_claim_digest
      && receipt.permit_outcome_digest === permit.permit_outcome_digest
      && receipt.checkpoint_sequence === permit.checkpoint_sequence
      && receipt.authority_digest === permit.authority_digest
      && receipt.outcome === permit.invocation_outcome && receipt.exit_status === permit.exit_status
      && receipt.signal === permit.signal && receipt.error_code === permit.error_code && receipt.termination_request_state === permit.termination_request_state
      && receipt.termination_request_digest === permit.termination_request_digest
    return receipt.schema_version === 'qbt-exploration-action-route-receipt/v2'
      && permitExact ? receipt.outcome : null
  } catch { return null }
}
export async function validateExplorationTerminalResult(runDir, manifest, result) {
  if (manifest.subtype !== 'exploration') return result
  const [budget, charter] = await Promise.all([readExactActionBudget(runDir, result.aux_id,
    result.generation), readJson(join(runDir, 'exploration', 'charters', `${result.aux_id}.json`), null)])
  const permits = budget?.permits ?? []
  const expected = permits.map((permit) => actionReceiptRef(result.aux_id, result.generation, permit.sequence))
  const cancellation = await readExplorationCancellationAuthority(runDir, result)
  const terminated = (permit) => cancellation && permit.refused === true && permit.refusal_reason === 'confirmed_termination'
    && permit.termination_receipt_sha256 === cancellation.termination.confirmation.receipt_digest
    || cancellation && permit.invocation_outcome === 'timed_out'
      && permit.termination_request_state === 'requested'
      && permit.termination_request_digest
        === cancellation.termination.request.termination_request_digest
  const routeOutcomes = await Promise.all(permits.map(async (permit) => terminated(permit)
    ? 'timed_out' : exactRouteReceipt(runDir, result.aux_id, result.generation, permit)))
  const routeExact = routeOutcomes.every(Boolean)
  const receiptsExact = canonicalLeanJson(result.action_receipt_refs) === canonicalLeanJson(expected)
    && permits.every((permit) => permit.completed_at || permit.refused === true) && routeExact
  const actionRequired = !['blocked', 'cancelled'].includes(result.outcome)
  const positive = result.positive_control?.passed === true && Array.isArray(result.positive_control.evidence_refs) && result.positive_control.evidence_refs.length > 0
    && result.positive_control.evidence_refs.every((ref) => result.evidence_refs.includes(ref))
  const passed = result.outcome !== 'passed'
    || (canonicalLeanJson(result.oracle) === canonicalLeanJson(charter?.oracle)
      && result.evidence_refs.length > 0 && positive)
  const truthfulOutcome = routeOutcomes.every((outcome) => outcome === 'succeeded')
    || (routeOutcomes.every((outcome) => ['succeeded', 'refused', 'nonzero_exit',
      'spawn_failed'].includes(outcome)) && ['blocked', 'inconclusive'].includes(result.outcome))
    || (routeOutcomes.includes('timed_out') && result.outcome === 'cancelled' && cancellation)
  const exact = charter?.charter_id === result.aux_id && result.source_fingerprint === manifest.source_fingerprint
    && ['reserved', 'settled'].includes(budget?.status) && budget.browser_binding_state === 'bound' && receiptsExact
    && (!actionRequired || permits.length > 0) && passed && truthfulOutcome
  if (!exact) throw Object.assign(new Error('EXPLORATION_RESULT_AUTHORITY_INVALID: action receipts or frozen oracle differ'), { code: 'EXPLORATION_RESULT_AUTHORITY_INVALID' })
  return result
}
export async function screenshotPublicationReceipts(runDir, auxId, basenames) {
  return Promise.all((basenames ?? []).map(async (basename) => {
    if (!/^[A-Za-z0-9._-]+$/.test(basename) || ['.', '..'].includes(basename)) throw Object.assign(new Error('AUXILIARY_SCREENSHOT_INVALID: unsafe basename'), { code: 'AUXILIARY_SCREENSHOT_INVALID' })
    const bytes = await readFile(join(runDir, 'auxiliary', auxId, 'screenshots', basename))
    return { basename, sha256: sha256Bytes(bytes) } }))
}
export async function assertFreshTerminalPublications(runDir, result) {
  const [events, usage, usageLog] = await Promise.all([readEvents(runDir),
    readJson(join(runDir, 'auxiliary', result.aux_id, 'usage.json'), null), readFile(join(runDir, 'control', 'auxiliary_usage.jsonl'), 'utf8').catch((error) => error.code === 'ENOENT' ? '' : Promise.reject(error))])
  let usageRows = null; try { usageRows = usageLog.split('\n').filter(Boolean).map(JSON.parse) } catch { usageRows = null }
  const ended = events.some((event) => event.kind === 'object_end' && event.unit_kind === 'auxiliary' && event.object_name === result.aux_id && event.attempt === result.generation)
  const logged = usageRows?.some((row) => row.aux_id === result.aux_id && row.generation === result.generation)
  if (ended || usage !== null || usageRows === null || logged) throw Object.assign(new Error('AUXILIARY_TERMINAL_RECEIPT_MISMATCH: fresh terminal publications already exist'), { code: 'AUXILIARY_TERMINAL_RECEIPT_MISMATCH' })
}
export async function assertExistingTerminalPublications(runDir, result, receipt, { historical = false } = {}) {
  const [dispatches, attempt, events, usage, usageLog] = await Promise.all([readStageDispatches(runDir, 'execution'),
    readJson(join(runDir, 'auxiliary', result.aux_id, 'attempts', String(result.generation), 'attempt.json'), null),
    readEvents(runDir), readJson(join(runDir, 'auxiliary', result.aux_id, 'usage.json'), null),
    readFile(join(runDir, 'control', 'auxiliary_usage.jsonl'), 'utf8').catch(() => '')])
  const dispatch = dispatches.filter((row) => row.unit_kind === 'auxiliary' && row.unit_id === result.aux_id && row.generation === result.generation)
  const endings = events.filter((event) => event.kind === 'object_end' && event.unit_kind === 'auxiliary' && event.object_name === result.aux_id && event.attempt === result.generation)
  const ended = endings.length === 1 && endings[0].status === result.outcome && endings[0].timestamp === result.finished_at
  const expectedUsage = result.usage === null ? { duration_ms: null,
    duration_provenance: result.active_seconds_provenance, usage_provenance: result.usage_provenance }
    : { ...result.usage, duration_ms: result.active_seconds === null ? null : result.active_seconds * 1000, ...(result.active_seconds === null ? { duration_provenance: result.active_seconds_provenance } : {}) }
  const expectedLog = { schema_version: 'qbt-auxiliary-usage/v1', aux_id: result.aux_id, generation: result.generation, active_seconds: result.active_seconds, usage: result.usage }
  let usageRows = []; try { usageRows = usageLog.split('\n').filter(Boolean).map(JSON.parse) } catch { usageRows = [] }
  const matchingUsage = usageRows.filter((row) => row.aux_id === result.aux_id && row.generation === result.generation)
  const archivedUsage = historical ? await readJson(join(runDir, 'auxiliary', result.aux_id,
    'attempts', String(result.generation), 'usage_record.json'), null) : null
  const latest = historical ? await readJson(join(runDir, 'auxiliary', result.aux_id, 'result.json'), null) : result
  const archiveExact = !archivedUsage || canonicalLeanJson(archivedUsage) === canonicalLeanJson(expectedLog)
  const currentExact = latest?.generation === result.generation && canonicalLeanJson(latest) === canonicalLeanJson(result)
    && canonicalLeanJson(usage) === canonicalLeanJson(expectedUsage)
  const usagePublished = archiveExact && (currentExact || (historical && archivedUsage && latest?.generation > result.generation))
    && matchingUsage.length === 1 && canonicalLeanJson(matchingUsage[0]) === canonicalLeanJson(expectedLog)
  const screenshots = await screenshotPublicationReceipts(runDir, result.aux_id, receipt.screenshot_basenames).catch(() => null)
  const exact = dispatch.length === 1 && canonicalLeanJson(receipt.dispatch_identity) === canonicalLeanJson(dispatch[0].dispatch_identity) && canonicalLeanJson(receipt.actor) === canonicalLeanJson(attempt?.actor ?? null)
    && Array.isArray(receipt.screenshot_basenames) && screenshots && canonicalLeanJson(receipt.screenshots) === canonicalLeanJson(screenshots) && ended && usagePublished
  if (!exact) throw Object.assign(new Error('AUXILIARY_TERMINAL_RECEIPT_MISMATCH: terminal publications differ'), { code: 'AUXILIARY_TERMINAL_RECEIPT_MISMATCH' })
}
