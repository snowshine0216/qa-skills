import { dispatchReplayCampaignCommand } from './replayBind.mjs'

const failure = message => { throw new Error(`CAMPAIGN_CLI: ${message}`) }
const immutable = value => Object.freeze(structuredClone(value))
const trialCommands = new Set(['run', 'resume', 'evaluate', 'verify'])
const SHA = /^[0-9a-f]{64}$/

const requireBoundary = (value, name) => {
  if (typeof value !== 'function') failure(`${name} trusted boundary is required`)
  return value
}
const assertIdentity = identity => {
  if (!identity?.case_id || !identity?.lane || !Number.isInteger(identity.trial) || !Number.isInteger(identity.attempt)) failure('trial command requires an explicit attempt-qualified identity')
  return immutable(identity)
}
const status = (value, text, extra = {}) => immutable({ status: value, text, ...extra })
const attemptKey = identity => `${identity.case_id}/${identity.lane}/${identity.trial}/${identity.attempt}`
const defaultEventId = ({ type, identity }) => `${type}-${identity.case_id}-${identity.lane}-${identity.trial}-${identity.attempt}-${Date.now()}`
const event = (eventId, type, identity, extra = {}) => ({ event_id: eventId({ type, identity }), type, identity, ...extra })

const acquireLease = async (leaseFor, identity) => {
  const lease = leaseFor(identity)
  if (!lease || typeof lease.acquire !== 'function' || typeof lease.release !== 'function') failure('attempt-qualified lease is required')
  await lease.acquire({ identity })
  return lease
}

const resumeState = async (eventStore, identity) => {
  const attempt = (await eventStore.replay()).attempts?.[attemptKey(identity)]
  if (!['qpo_running', 'qpo_paused', 'qpo_halted', 'qpo_authorized', 'qpo_bound', 'qpo_completed'].includes(attempt?.stage)) failure('resume requires a persisted same-attempt QPO running, pause, halt, authorized, bound, or completed state')
  if (attempt.stage === 'qpo_completed' && !SHA.test(attempt.binding_digest ?? '')) failure('completed resume requires the durable same-attempt QPO binding')
  return immutable(attempt)
}

const bindingDigest = binding => binding?.binding_digest ?? binding?.issued_receipt?.digest
const qpoState = qpo => ['paused', 'halted'].includes(qpo?.state) ? qpo.state : 'completed'

const resolveQpoRunId = async ({ identity, services, mode }) => {
  if (mode === 'fixture') return null
  const qpoRunId = await requireBoundary(services.resolveQpoRunId, 'resolveQpoRunId')({ identity })
  if (typeof qpoRunId !== 'string' || !qpoRunId.startsWith('/')) failure('canonical same-attempt QPO run is required')
  return qpoRunId
}

const authorizeResume = async ({ identity, persisted, services, eventStore, eventId, mode, receiptPath }) => {
  if (!['qpo_paused', 'qpo_halted', 'qpo_authorized'].includes(persisted?.stage)) return null
  if (mode === 'live' && persisted.stage === 'qpo_paused' && persisted.pause_reason === 'spawn_manifest'
    && SHA.test(persisted.receipt_digest ?? '')) {
    return { receipt_digest: persisted.receipt_digest }
  }
  const haltedEventId = persisted.stage === 'qpo_authorized' ? persisted.authorization_halted_event_id : persisted.lastEventId
  const authorization = typeof services.readResumeAuthorization === 'function'
    ? await services.readResumeAuthorization({ identity, qpoRunId: persisted.qpo_run_id, haltedEventId, receiptPath })
    : mode === 'fixture' ? { receipt_digest: '0'.repeat(64) } : failure('operator resume authorization reader is required')
  if (!SHA.test(authorization?.receipt_digest ?? '')) failure('operator resume authorization requires a durable receipt digest')
  if (persisted.stage === 'qpo_authorized') {
    if (authorization.receipt_digest !== persisted.receipt_digest) failure('operator resume authorization receipt drifted')
    return authorization
  }
  await eventStore.append(event(eventId, 'qpo_resume_authorized', identity, { receipt_digest: authorization.receipt_digest, qpo_run_id: persisted.qpo_run_id, halted_event_id: haltedEventId }))
  return authorization
}

const completeBoundAttempt = async ({ identity, bindingDigest: digest, receiptDigest, services, eventStore, eventId }) => {
  if (typeof services.verifyBinding === 'function') {
    const verified = await services.verifyBinding({ identity, bindingDigest: digest })
    if (verified?.ok !== true) failure('trusted QPO binding rejected this attempt')
  }
  if (typeof services.disposeBoundWorkspace === 'function') await services.disposeBoundWorkspace({ identity, bindingDigest: digest })
  await eventStore.append(event(eventId, 'qpo_completed', identity, { binding_digest: digest, ...(receiptDigest ? { receipt_digest: receiptDigest } : {}) }))
  return immutable({ ok: true, identity, binding_digest: digest })
}

const reverifyCompletedAttempt = async ({ identity, digest, services }) => {
  const verified = await requireBoundary(services.verifyBinding, 'verifyBinding')({
    identity, bindingDigest: digest,
  })
  if (verified?.ok !== true) failure('trusted QPO binding rejected this completed attempt')
  return immutable({ ok: true, binding_digest: digest })
}

const executeTrialWork = async ({ command, identity, services, eventStore, eventId, receiptDigest, parentReceiptPath, executionGateAssignmentsPath }) => {
  const resume = command === 'resume'
  const qpo = resume
    ? await requireBoundary(services.resumeQpo, 'resumeQpo')({ identity, resumeIdentity: identity, parentReceiptPath, executionGateAssignmentsPath })
    : await requireBoundary(services.runQpo, 'runQpo')({ identity, parentReceiptPath, executionGateAssignmentsPath })
  const state = qpoState(qpo)
  if (state !== 'completed') {
    await eventStore.append(event(eventId, `qpo_${state}`, identity, { reason: qpo.reason ?? 'QPO nonterminal boundary', ...(qpo.claim_digest ? { claim_digest: qpo.claim_digest } : {}), ...(qpo.qpo_run_id ?? qpo.qpo_run_dir ? { qpo_run_id: qpo.qpo_run_id ?? qpo.qpo_run_dir } : {}) }))
    return { state, qpo: immutable(qpo ?? {}) }
  }
  const binding = await requireBoundary(services.bindQpo, 'bindQpo')({ identity, qpo })
  const digest = bindingDigest(binding)
  if (binding?.ok !== true || !SHA.test(digest ?? '')) failure('trusted QPO binding rejected this attempt')
  await eventStore.append(event(eventId, 'qpo_bound', identity, { binding_digest: digest, ...(receiptDigest ? { receipt_digest: receiptDigest } : {}) }))
  await completeBoundAttempt({ identity, bindingDigest: digest, receiptDigest, services, eventStore, eventId })
  const { workspace: _workspace, ...issued } = qpo ?? {}
  return { state: 'completed', qpo: immutable(issued), binding: immutable(binding) }
}

const executeTrial = async ({ command, identity, services, eventStore, leaseFor, eventId, mode, operatorDecisionReceipt, parentReceiptPath, executionGateAssignmentsPath }) => {
  const resume = command === 'resume'
  const persisted = resume ? await resumeState(eventStore, identity) : null
  const lease = await acquireLease(leaseFor, identity)
  let started = resume
  let enteredQpo = false
  let workError
  let qpoRunId = persisted?.qpo_run_id ?? null
  try {
    if (persisted?.stage === 'qpo_completed') return {
      state: 'completed', qpo: {},
      binding: await reverifyCompletedAttempt({
        identity, digest: persisted.binding_digest, services,
      }),
    }
    if (persisted?.stage === 'qpo_bound') return await completeBoundAttempt({ identity, bindingDigest: persisted.binding_digest, receiptDigest: persisted.receipt_digest, services, eventStore, eventId }).then(binding => ({ state: 'completed', qpo: {}, binding }))
    const recovered = resume && !qpoRunId && ['qpo_paused', 'qpo_halted'].includes(persisted?.stage)
      ? await resolveQpoRunId({ identity, services, mode })
      : null
    if (recovered) qpoRunId = recovered
    const resumable = recovered ? { ...persisted, qpo_run_id: recovered } : persisted
    const authorization = await authorizeResume({ identity, persisted: resumable, services, eventStore, eventId, mode, receiptPath: operatorDecisionReceipt })
    if (mode === 'live' && !parentReceiptPath) failure('live run and resume require an absolute --parent-receipt')
    if (!resume && mode === 'live') {
      await requireBoundary(services.prepareQpoAttempt, 'prepareQpoAttempt')({ identity, parentReceiptPath })
      qpoRunId = await resolveQpoRunId({ identity, services, mode })
    }
    if (!resume) {
      await eventStore.append(event(eventId, 'attempt_started', identity)); started = true
    }
    enteredQpo = true
    return await executeTrialWork({ command, identity, services, eventStore, eventId, receiptDigest: authorization?.receipt_digest ?? persisted?.receipt_digest, parentReceiptPath, executionGateAssignmentsPath })
  } catch (error) {
    workError = error
    if (started && enteredQpo && !(await eventStore.replay()).attempts?.[attemptKey(identity)]?.stage?.includes('bound')) {
      await eventStore.append(event(eventId, 'qpo_paused', identity, { reason: error.message, ...(qpoRunId ? { qpo_run_id: qpoRunId } : {}) })).catch(() => {})
    }
    throw error
  } finally {
    try {
      if (workError && !started && typeof lease.abort === 'function') await lease.abort()
      else await lease.release()
    } catch (error) { if (!workError) throw error }
  }
}

const openEvaluation = async ({ identity, services, eventStore }) => {
  const attempt = (await eventStore.replay()).attempts?.[attemptKey(identity)]
  if (attempt?.stage !== 'qpo_completed' || !SHA.test(attempt.binding_digest ?? '')) failure('evaluation requires the same attempt QPO completed binding')
  const opened = await requireBoundary(services.openEvaluation, 'openEvaluation')({ identity, binding_digest: attempt.binding_digest })
  if (opened?.binding_digest !== attempt.binding_digest) failure('answer-key firewall did not bind this QPO attempt')
  return immutable({ ...opened, ...(attempt.exact_digest ? { exact_digest: attempt.exact_digest } : {}) })
}

const executeEvaluation = async ({ identity, exactOnly, services, eventStore, leaseFor, eventId }) => {
  const opened = await openEvaluation({ identity, services, eventStore })
  const lease = await acquireLease(leaseFor, identity)
  let started = false
  try {
    await eventStore.append(event(eventId, 'evaluation_started', identity)); started = true
    const exact = await requireBoundary(services.exactEvaluate, 'exactEvaluate')({ identity, opened })
    if (exact?.status !== 'valid') {
      if (!SHA.test(exact?.issued_receipt?.digest ?? '')) failure('invalid exact completion requires an issued exact receipt')
      await eventStore.append(event(eventId, 'evaluation_terminal', identity, { terminal: 'invalid', exact_digest: exact.issued_receipt.digest }))
      return { terminal: 'invalid', exact: immutable(exact ?? {}), exactInvalid: true }
    }
    if (exactOnly) {
      if (!SHA.test(exact.issued_receipt?.digest ?? '')) failure('exact-only completion requires an issued exact receipt')
      await eventStore.append(event(eventId, 'exact_completed', identity, { exact_digest: exact.issued_receipt.digest }))
      return { terminal: 'exact_valid', exact: immutable(exact), exactOnly: true }
    }
    if (!SHA.test(exact.issued_receipt?.digest ?? '')) failure('semantic evaluation requires an issued exact receipt')
    await eventStore.append(event(eventId, 'exact_issued', identity, { exact_digest: exact.issued_receipt.digest }))
    const semantic = await requireBoundary(services.semanticEvaluate, 'semanticEvaluate')({ identity, exact, opened })
    if (semantic?.pending === true) {
      await eventStore.append(event(eventId, 'evaluation_paused', identity, { reason: 'semantic judge manifest pending' }))
      return { terminal: 'paused', exact: immutable(exact), semantic: immutable(semantic), relay_claims: immutable((semantic.spawn_manifests ?? []).map(manifest_path => ({ state: 'claimed', manifest_path }))) }
    }
    const reconciliation = await requireBoundary(services.reconcile, 'reconcile')({ identity, exact, semantic })
    const terminal = reconciliation?.status === 'valid' ? 'completed' : 'invalid'
    await eventStore.append(event(eventId, 'evaluation_terminal', identity, { terminal }))
    return { terminal, exact: immutable(exact), semantic: immutable(semantic ?? {}), reconciliation: immutable(reconciliation ?? {}) }
  } catch (error) {
    if (started) {
      const retryableExactReaderFailure = String(error?.message ?? '').startsWith('EXACT_ATTEMPT:') && !opened.exact_digest
      await eventStore.append(event(eventId, retryableExactReaderFailure ? 'evaluation_failed' : 'evaluation_terminal', identity, {
        ...(retryableExactReaderFailure ? {} : { terminal: 'invalid' }),
        ...(retryableExactReaderFailure || !opened.exact_digest ? {} : { exact_digest: opened.exact_digest }),
        reason: error.message,
      }))
    }
    throw error
  } finally { await lease.release() }
}

export const createCampaignCli = ({ readConfig, parseArgs, mode, services = {}, eventStore, leaseFor, eventId = defaultEventId } = {}) => {
  requireBoundary(readConfig, 'readConfig'); requireBoundary(parseArgs, 'parseArgs')
  if (!['fixture', 'live'].includes(mode)) failure('mode must be fixture or live')
  if (!eventStore || typeof eventStore.append !== 'function') failure('event store is required')
  if (typeof leaseFor !== 'function') failure('attempt-qualified lease factory is required')
  const execute = async argv => {
    const config = await readConfig()
    const parsed = immutable(parseArgs(argv, config))
    const replayed = await dispatchReplayCampaignCommand({ parsed, config, services, eventStore, leaseFor, eventId })
    if (replayed) return replayed
    if (parsed.command === 'prepare') {
      const prepared = await requireBoundary(services.prepare, 'prepare')({ mode, campaign: parsed.campaign, caseId: parsed.caseId, captureRequestPath: parsed.captureRequestPath, captureAuthorizationPath: parsed.captureAuthorizationPath })
      if (prepared?.pending === true) {
        const relay_claims = (prepared.spawn_manifests ?? []).map(manifest_path => immutable({ state: 'claimed', manifest_path }))
        return status('PREPARATION_PENDING', 'PREPARATION_PENDING', { prepared: immutable(prepared), relay_claims })
      }
      return status('INPUTS_PREPARED', 'INPUTS_PREPARED', { prepared: immutable(prepared ?? {}) })
    }
    if (parsed.command === 'verify' && parsed.inputsOnly) {
      const verified = await requireBoundary(services.verifyInputs, 'verifyInputs')({ campaign: parsed.campaign })
      if (verified?.ok !== true) failure(`trusted input verification failed: ${JSON.stringify(verified ?? null)}`)
      return status('INPUTS_VALID', 'INPUTS_VALID', { verification: immutable(verified) })
    }
    if (trialCommands.has(parsed.command) && parsed.identity) {
      const identity = immutable({ campaign: parsed.campaign, ...assertIdentity(parsed.identity) })
      if (parsed.command === 'verify') {
        const verification = await requireBoundary(services.verifyTrial, 'verifyTrial')({ identity })
        if (verification?.ok !== true) failure('trusted trial verification failed')
        return status('TRIAL_VALID', 'TRIAL_VALID', { verification: immutable(verification) })
      }
      if (parsed.command === 'evaluate') {
        const evaluation = await executeEvaluation({ identity, exactOnly: parsed.exactOnly, services, eventStore, leaseFor, eventId })
        if (evaluation.exactInvalid) return status('EXACT_INVALID', 'EXACT_INVALID', evaluation)
        if (evaluation.exactOnly) return status('EXACT_VALID', 'EXACT_VALID', evaluation)
        if (evaluation.terminal === 'paused') return status('EVALUATION_PAUSED', 'EVALUATION_PAUSED', evaluation)
        return status('EVALUATION_COMPLETE', 'EVALUATION_COMPLETE', evaluation)
      }
      const trial = await executeTrial({ command: parsed.command, identity, services, eventStore, leaseFor, eventId, mode, operatorDecisionReceipt: parsed.operatorDecisionReceipt, parentReceiptPath: parsed.parentReceiptPath, executionGateAssignmentsPath: parsed.executionGateAssignmentsPath })
      return trial.state === 'completed'
        ? status('QPO_TRIAL_COMPLETE', 'QPO_TRIAL_COMPLETE', trial)
        : status(`QPO_${trial.state.toUpperCase()}`, `QPO_${trial.state.toUpperCase()}`, { ...trial, relay_claims: trial.qpo?.relay_claims ?? [] })
    }
    if (parsed.command === 'verify' && parsed.caseId) {
      const verification = await requireBoundary(services.verifyFeature, 'verifyFeature')({ campaign: parsed.campaign, case_id: parsed.caseId })
      if (verification?.ok !== true) failure('feature repetition verification failed')
      return status('FEATURE_VALID', 'FEATURE_VALID', { verification: immutable(verification) })
    }
    if (parsed.command === 'report') {
      const report = await requireBoundary(services.report, 'report')({ campaign: parsed.campaign, case_id: parsed.caseId })
      if (typeof report?.markdown !== 'string') failure('trusted report builder did not return markdown')
      return status('REPORT_READY', 'REPORT_READY', { report: immutable(report) })
    }
    failure(`unsupported command ${parsed.command}`)
  }
  return Object.freeze({ execute })
}
