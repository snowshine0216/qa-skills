import { defaultAttribution } from '../quality/attribution-capability.mjs'
import { readAttributionSource } from '../quality/attribution-acquire.mjs'
import { defaultFeature } from '../feature-execution/capability.mjs'
import { readFeatureSource } from '../feature-execution/acquire.mjs'
import { defaultRca } from '../rca/capability.mjs'
import { readRcaSource } from '../rca/candidate-sync.mjs'
import { defaultGithub } from '../pr-measures/capability.mjs'
import { readPrSource } from '../pr-measures/evidence.mjs'
import { registeredSources } from './catalog.mjs'
import { readRttSource } from '../rtt/evidence.mjs'
import { defaultRtt } from '../rtt/capability.mjs'
import { randomUUID } from 'node:crypto'
import { readLocalSource } from './local.mjs'
import { startAttempt } from './start.mjs'
import { listAttempts } from './read.mjs'
import { markRunning, completeSource } from './transition.mjs'
import { registerExecutor, closeExecutor } from './owner.mjs'

function failureReceipt(error, request, captured) {
  const code = error.code ?? error.message
  return { reason: /^[A-Z_]+$/.test(code) ? code : 'LOCAL_READ_FAILED', retryable: true,
    source: captured.descriptor, requestedWindow: request.window,
    action: 'Check the registered original and its dependencies, then retry the captured request.' }
}

async function executeSource(context, attempt, captured) {
  const row = markRunning(context, attempt.attemptId, captured.sourceKey)
  if (!row) return
  const operation = { attemptId: attempt.attemptId, sourceKey: captured.sourceKey, expectedRevision: row.revision }
  let result
  try {
    result = await (captured.adapter === 'jira-issue-attribution/v1' ? readAttributionSource : captured.adapter === 'local-feature-execution/v1' ? readFeatureSource : captured.adapter === 'jira-rca-candidates/v1' ? readRcaSource : captured.adapter === 'github-automation-prs/v1' ? readPrSource : captured.adapter === 'jira-rtt/v1' ? readRttSource : context.readSource)({
      root: context.root, dbPath: context.dbPath, captured, request: attempt.request, rtt: context.rtt, github: context.github, rca: context.rca, feature: context.feature, attribution: context.attribution, clock: context.clock })
  } catch (error) {
    completeSource(context, { ...operation, state: 'failed',
      receipt: failureReceipt(error, attempt.request, captured) })
    return
  }
  const partial = Boolean(result.partial || result.receipt.rejectedMembers?.length)
  try {
    completeSource(context, { ...operation, state: partial ? 'partial' : 'succeeded', source: result.source,
      receipt: { ...result.receipt, readAt: context.clock(), retryable: partial,
        ...(partial ? { reason: result.receipt.reason ?? (result.source.items.length ? 'MEMBERS_QUARANTINED' : 'NO_USABLE_RECORDS') } : {}) } })
  } catch (error) {
    if (!['SOURCE_ID_CONFLICT', 'RCA_DOMAIN_CONFLICT', 'FEATURE_DOMAIN_CONFLICT'].includes(error.code)) throw error
    completeSource(context, { ...operation, state: 'failed', receipt: failureReceipt(error, attempt.request, captured) })
  }
}

export function createSyncExecutor({ root, appDbPath, sync = {} }) {
  const context = { root, dbPath: appDbPath, executorId: randomUUID(),
    clock: () => new Date().toISOString(), readSource: readLocalSource, rtt: defaultRtt(), github: defaultGithub(root), rca: defaultRca(), feature: defaultFeature(), attribution: defaultAttribution(root), ...sync }
  registerExecutor(context)
  const pending = new Set()
  const errors = []
  const dispatch = attempt => {
    for (const captured of attempt.request.requestedSources) {
      const operation = executeSource(context, attempt, captured)
        .catch(error => {
          if (!['TERMINAL_RESULT_CONFLICT', 'STALE_SOURCE_RUN'].includes(error.code)) {
            errors.push({ attemptId: attempt.attemptId, sourceKey: captured.sourceKey,
              reason: 'RECEIPT_NOT_SAVED', action: 'Restart this executor to recover interrupted work, then retry.' })
          }
          context.onError?.(error)
        })
      pending.add(operation)
      void operation.finally(() => pending.delete(operation))
    }
  }
  return {
    start(body, retry = false) {
      const result = startAttempt(context, body, retry)
      if (!result.replayed) setImmediate(() => dispatch(result.attempt))
      return result.attempt
    },
    list: () => listAttempts(appDbPath),
    errors: () => [...errors],
    catalog: () => registeredSources(root, context.rtt, context.github, context.rca, context.feature, context.attribution),
    unavailable: () => [...(context.feature ? [] : [{ id: 'local-feature-execution', reason: 'FEATURE_UNCONFIGURED', action: 'Set QA_PLANS_ROOT to existing native Feature/runs/Run evidence.' }]),...(context.rca ? [] : [{ id: 'jira-rca-candidates', reason: 'RCA_UNAVAILABLE', action: 'Configure existing Jira reads or a server-owned candidate package replay.' }]),...(context.rtt ? [] : [{ id: 'jira-rtt-verification', reason: 'RTT_UNAVAILABLE',
      action: 'Configure the existing Jira credentials for the accepted site, or provide a server-owned immutable replay package.' }]),
      ...(context.github ? [] : [{ id: 'github-automation-prs', reason: 'PR_SOURCE_LEDGER_UNAVAILABLE',
        action: 'Configure the existing progress source ledger and approved reviewer; read-only GitHub acquisition does not create that ledger.' }])],
    close: () => closeExecutor(context),
  }
}
