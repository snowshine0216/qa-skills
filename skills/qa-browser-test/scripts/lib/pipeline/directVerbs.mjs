import { assertProgressRecoveryClear } from '../progress-tracking/progressRecovery.mjs'
export const SUB_COMMAND_VERBS = Object.freeze({
  'update-meta': 'handleUpdateMeta',
  reconcile: 'handleReconcile',
  'mark-object-dispatched': 'handleMarkDispatched',
  'mark-scenario-dispatched': 'handleMarkDispatched',
  'write-object-meta': 'handleCommitUnit',
  'write-meta': 'handleCommitUnit',
  'write-standalone-usage': 'handleWriteStandaloneUsage',
})
const LAZY_VERBS = Object.freeze({
  'record-blocker-resolution': async (opts) => (await import('../execution-control/recoveryCli.mjs')).recordBlockerResolutionCli(opts),
  'resume-affected': async (opts) => (await import('../execution-control/recoveryCli.mjs')).resumeAffectedCli(opts),
  'prepare-auxiliary': async (opts) => (await import('../execution-control/auxiliaryCli.mjs')).prepareAuxiliaryCli(opts),
  'mark-auxiliary-dispatched': async (opts) => (await import('../execution-control/auxiliaryCli.mjs')).markAuxiliaryDispatchedCli(opts),
  'commit-auxiliary': async (opts) => (await import('../execution-control/auxiliaryCli.mjs')).commitAuxiliaryCli(opts),
  'record-checkpoint': async (opts) => (await import('../execution-control/checkpointCli.mjs')).recordCheckpointCli(opts),
  'ack-control': async (opts) => (await import('../execution-control/checkpointCli.mjs')).ackControlCli(opts),
  'adopt-execution-policy': async (opts) => (await import('../execution-control/policyCli.mjs')).adoptExecutionPolicy(opts),
  'disable-execution-policy': async (opts) => (await import('../execution-control/policyCli.mjs')).disableExecutionPolicy(opts),
  'set-exploration-admission': async (opts) => (await import('../execution-control/policyCli.mjs')).setExplorationAdmission(opts),
  'run-exploration-action': async (opts, dependencies) => runExplorationActionVerb(opts, dependencies?.runAuxiliaryActionCli),
  'assign-exploration-lease': async (opts) => (await import('../exploration/leaseAuthority.mjs')).assignExplorationLeaseCli(opts),
  'submit-exploration-decision': async (opts) => (await import('../exploration/parentDecisionRepository.mjs')).submitExplorationDecisionCli(opts),
  'record-runtime-binding': runtimeAdapterVerb,
  'request-runtime-termination': runtimeAdapterVerb,
  'record-runtime-termination': runtimeAdapterVerb,
  'advance-dispatch-pool': async (opts) => (await import('../dispatch-control/advanceDispatchPoolCli.mjs')).runAdvanceDispatchPoolCli(opts),
  'ensure-lanes-authed': async (opts) => (await import('../browser-session/ensureLanesAuthed.mjs')).runEnsureLanesAuthedCli(opts),
  invalidate: async (opts) => (await import('../run-context/runInvalidationCli.mjs')).runInvalidateCli(opts),
  'campaign-report': async (opts) => (await import('../run-reporting/campaignReportCli.mjs')).runCampaignReportCli(opts),
  'prep-batch': async (opts) => (await import('../batch/prepBatch.mjs')).runPrepBatchCli(opts),
  'dispatch-batch': async (opts) => (await import('../batch/dispatchBatch.mjs')).runDispatchBatchCli(opts),
  'commit-batch': async (opts) => (await import('../batch/commitBatch.mjs')).runCommitBatchCli(opts),
  'waive-gate': async (opts) => (await import('../coverage-contract/v3AdminCli.mjs')).runWaiveGateCli(opts),
  'reingest-unit': async (opts) => (await import('../coverage-contract/v3AdminCli.mjs')).runReingestUnitCli(opts),
  'record-manual-gate': async (opts) => (await import('../coverage-contract/v3AdminCli.mjs')).runRecordManualGateCli(opts),
  'reset-dependency-classification': async (opts) => (await import('../coverage-contract/v3AdminCli.mjs')).runResetDependencyClassificationCli(opts),
  continue: async (opts) => (await import('../continuation/continuationCli.mjs')).runContinueCli(opts),
})
async function runtimeAdapterVerb(opts) { return (
  await import('../dispatch-control/runtimeTerminationAdapterCli.mjs')).runRuntimeTerminationAdapterCli(opts) }
const routeFail = (code, detail) => Object.assign(new Error(`${code}: ${detail}`), { code })
async function priorSequenceRefusal(directory, currentReceipt, auxId, generation) {
  const [{ readdir }, { readJson }] = await Promise.all([import('node:fs/promises'),
    import('../../../../../lib/json-io.mjs')])
  const names = (await readdir(directory)).filter((name) => name.endsWith('.route-receipt.json')
    && name !== currentReceipt)
  const receipts = await Promise.all(names.map((name) => readJson(`${directory}/${name}`, null)))
  return receipts.some((receipt) => receipt?.aux_id === auxId && receipt.generation === generation
    && receipt.permit_sequence === null && receipt.error_code === 'ACTION_ROUTE_SEQUENCE_MISMATCH')
}
async function claimRoute(opts, claim, claimDigest, expected, path) {
  if (await priorSequenceRefusal(expected, `${path.basename(opts.actionArgvFile)}.route-receipt.json`,
    opts.auxId, claim.generation)) throw routeFail('ACTION_ROUTE_SEQUENCE_MISMATCH',
    'a prior filename sequence refusal invalidated this attempt')
  try { await writeRouteRecord(`${opts.actionArgvFile}.route-claim.json`, claim); return false } catch (error) {
    if (error.code !== 'EEXIST') throw error
    const { readJson } = await import('../../../../../lib/json-io.mjs')
    const [existing, receipt] = await Promise.all([readJson(`${opts.actionArgvFile}.route-claim.json`, null),
      readJson(`${opts.actionArgvFile}.route-receipt.json`, null)])
    const { canonicalLeanJson } = await import('../../../../../lib/canonical-json.mjs')
    const repairable = receipt?.schema_version === 'qbt-exploration-action-route-receipt/v2'
      && receipt.route_claim_digest === claimDigest && receipt.outcome === 'timed_out'
      && receipt.termination_request_state === 'request_failed'
    if (receipt && !repairable || canonicalLeanJson(existing) !== canonicalLeanJson(claim)) throw routeFail(
      'ACTION_ROUTE_ARGV_REPLAYED', 'argv claim differs or is terminal')
    return repairable
  }
}
async function actionArgv(opts, generation) {
  let parsed, content; if (!opts.actionArgvFile) throw routeFail('ACTION_ROUTE_ARGV_INVALID', '--action-argv-file is required')
  const path = await import('node:path')
  const expected = path.join(opts.runDir, 'auxiliary', opts.auxId, 'attempts', String(generation), 'actions')
  try {
    const { lstat, readFile, realpath } = await import('node:fs/promises')
    const info = await lstat(opts.actionArgvFile)
    const [realExpected, realFile] = await Promise.all([realpath(expected), realpath(opts.actionArgvFile)])
    if (!path.isAbsolute(opts.actionArgvFile) || path.normalize(opts.actionArgvFile) !== opts.actionArgvFile
        || !info.isFile() || info.isSymbolicLink() || path.dirname(realFile) !== realExpected
        || !/^action-[1-9][0-9]*\.json$/.test(path.basename(opts.actionArgvFile))) {
      throw routeFail('ACTION_ROUTE_ARGV_INVALID', 'argv file must be a confined regular attempt file')
    }
    content = await readFile(opts.actionArgvFile, 'utf8')
    parsed = JSON.parse(content)
  } catch (error) {
    if (error.code === 'ACTION_ROUTE_ARGV_INVALID') throw error
    throw routeFail('ACTION_ROUTE_ARGV_INVALID', error.message)
  }
  if (!Array.isArray(parsed) || parsed.length === 0 || parsed.some((value) => (
    typeof value !== 'string' || value.length === 0))) throw routeFail(
    'ACTION_ROUTE_ARGV_INVALID', 'action argv must be a nonempty string array')
  if (parsed.some((value) => value === '-s' || value === '--session' || value.startsWith('-s='))
      || ['kill-all', 'close-all'].includes(parsed[0])) throw routeFail(
    'ACTION_ROUTE_ARGV_INVALID', 'session and global browser commands are forbidden')
  const sequence = Number(opts.actionArgvFile.match(/action-([1-9][0-9]*)\.json$/)?.[1])
  const { sha256Bytes } = await import('../../../../../lib/canonical-json.mjs')
  const route = { aux_id: opts.auxId, generation, argv_path: opts.actionArgvFile,
    argv_sha256: sha256Bytes(content), action_sequence: sequence }
  const claim = { schema_version: 'qbt-exploration-action-route-claim/v1', ...route }
  const claimDigest = sha256Bytes((await import('../../../../../lib/canonical-json.mjs'))
    .canonicalLeanJson(claim))
  const repairableReceipt = await claimRoute(opts, claim, claimDigest, expected, path)
  return { argv: parsed, route, claimDigest, repairableReceipt }
}
async function writeRouteRecord(path, value) {
  const [{ writeFileAtomicExclusive }, { canonicalLeanJson }] = await Promise.all([
    import('../../../../../lib/json-io.mjs'), import('../../../../../lib/canonical-json.mjs')])
  return writeFileAtomicExclusive(path, canonicalLeanJson(value))
}
const writeCompletedRoute = async (path, value, repairable) => repairable
  ? (await import('../../../../../lib/json-io.mjs')).writeJsonAtomic(path, value)
  : writeRouteRecord(path, value)
const receiptPath = (opts) => `${opts.actionArgvFile}.route-receipt.json`
const noPermitReceipt = (action, errorCode) => ({
  schema_version: 'qbt-exploration-action-route-receipt/v2', ...action.route,
  route_claim_digest: action.claimDigest, permit_sequence: null, checkpoint_sequence: null,
  authority_digest: null, permit_outcome_digest: null, outcome: 'refused', exit_status: null,
  signal: null, error_code: errorCode, termination_request_state: 'not_required',
  termination_request_digest: null,
})
const completedReceipt = (action, result, outcome) => ({
  schema_version: 'qbt-exploration-action-route-receipt/v2', ...action.route,
  route_claim_digest: action.claimDigest, permit_sequence: result.permit_sequence,
  checkpoint_sequence: result.checkpoint_sequence ?? null, authority_digest: result.authority_digest ?? null,
  permit_outcome_digest: result.permit_outcome_digest ?? null, outcome, exit_status: result.status ?? null,
  signal: result.signal ?? null, error_code: result.error_code ?? null,
  termination_request_state: result.termination_request_state ?? 'not_required',
  termination_request_digest: result.termination_request_digest ?? null,
})
const outcomeError = (outcome) => outcome === 'refused' ? 'ACTION_CONTROL_REFUSED'
  : outcome === 'timed_out' ? 'ACTION_BROWSER_TIMED_OUT'
    : outcome === 'spawn_failed' ? 'ACTION_BROWSER_SPAWN_FAILED' : 'ACTION_BROWSER_NONZERO'
export async function runExplorationActionVerb(opts, injectedGateway) {
  const path = await import('node:path')
  if (typeof opts.runDir !== 'string' || !path.isAbsolute(opts.runDir)
      || path.normalize(opts.runDir) !== opts.runDir || path.parse(opts.runDir).root === opts.runDir
      || !/^aux-[a-f0-9]{64}$/.test(opts.auxId ?? '')) throw routeFail(
    'ACTION_ROUTE_IDENTITY_INVALID', 'run directory and safe auxiliary id are required')
  if (['session', 'sessionOwnerDir', 'browserCliPath'].some((key) => Object.hasOwn(opts, key))) throw routeFail(
    'ACTION_ROUTE_OVERRIDE_FORBIDDEN', 'browser authority overrides are forbidden')
  const generation = Number(opts.generation)
  if (!Number.isInteger(generation) || generation < 1) throw routeFail(
    'ACTION_ROUTE_GENERATION_INVALID', 'generation must be positive')
  const gateway = injectedGateway
    ?? (await import('../execution-control/auxiliaryActionCli.mjs')).runAuxiliaryActionCli
  const action = await actionArgv(opts, generation)
  let result
  try {
    result = await gateway({ runDir: opts.runDir, auxId: opts.auxId,
      generation, argv: action.argv, actionSequence: action.route.action_sequence,
      routeClaimDigest: action.claimDigest, requestTermination: requestActionTermination })
  } catch (error) {
    if (error.code !== 'ACTION_ROUTE_SEQUENCE_MISMATCH') throw error
    await writeRouteRecord(receiptPath(opts), noPermitReceipt(action, error.code))
    throw error
  }
  const matches = result?.permit_sequence === action.route.action_sequence
  if (!matches) {
    await writeRouteRecord(receiptPath(opts), noPermitReceipt(action, 'ACTION_ROUTE_SEQUENCE_MISMATCH'))
    throw routeFail('ACTION_ROUTE_SEQUENCE_MISMATCH', 'argv sequence differs from permit')
  }
  const outcome = result.outcome ?? (result.status === 0 ? 'succeeded' : 'nonzero_exit')
  await writeCompletedRoute(receiptPath(opts), completedReceipt(action, result, outcome),
    action.repairableReceipt)
  if (outcome !== 'succeeded') throw routeFail(outcomeError(outcome), outcome)
  console.log(JSON.stringify(result))
  return result
}
async function requestActionTermination({ runDir, auxId, generation }) {
  const [{ readStageDispatches }, { publishRuntimeTerminationRequest }] = await Promise.all([
    import('../dispatch-control/stageDispatchLedger.mjs'),
    import('../dispatch-control/runtimeTerminationAdapter.mjs'),
  ])
  const matches = (await readStageDispatches(runDir, 'execution')).filter((row) => (
    row.unit_kind === 'auxiliary' && row.unit_id === auxId && row.generation === generation))
  if (matches.length !== 1 || !matches[0].dispatch_identity) {
    throw routeFail('ACTION_ROUTE_TERMINATION_INVALID', 'exact booked dispatch is required')
  }
  return publishRuntimeTerminationRequest({ runDir, identity: matches[0].dispatch_identity,
    requestedAt: new Date().toISOString() })
}
export const DIRECT_VERB_STAGES = Object.freeze([...Object.keys(SUB_COMMAND_VERBS),
  ...Object.keys(LAZY_VERBS)].sort())
const tableLookup = (table, stage) => (Object.hasOwn(table, stage) ? table[stage] : null)
export const subCommandHandlerFor = (stage) => tableLookup(SUB_COMMAND_VERBS, stage)
export const lazyVerbFor = (stage) => tableLookup(LAZY_VERBS, stage)
export async function dispatchDirectVerb(opts, dependencies = {}) {
  await assertProgressRecoveryClear(opts.runDir)
  const subCommands = await import('../unit-commit/runStageSubCommands.mjs')
  const handlerName = subCommandHandlerFor(opts.stage)
  if (handlerName) {
    await subCommands[handlerName](opts)
    return true
  }
  const lazyVerb = lazyVerbFor(opts.stage)
  if (!lazyVerb) return false
  await lazyVerb(opts, dependencies)
  return true
}
