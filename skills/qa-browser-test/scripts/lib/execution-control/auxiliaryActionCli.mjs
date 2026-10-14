import { spawnSync } from 'node:child_process'
import { isAbsolute, normalize, parse } from 'node:path'
import { consumeActionPermit, readActionBudget,
  recordActionPermitOutcome } from '../exploration/actionBudget.mjs'

const SAFE_SESSION = /^[A-Za-z0-9][A-Za-z0-9_-]*$/
const fail = (code, detail) => Object.assign(new Error(`${code}: ${detail}`), { code })
const shellCompound = (value) => /(?:&&|\|\||\n|\r|`|\$\()/.test(value)

function assertGatewayInput({ argv, sessionName, sessionOwnerDir }) {
  if (!Array.isArray(argv) || argv.length === 0
      || argv.some((part) => typeof part !== 'string' || part.length === 0)) {
    throw fail('ACTION_ARGV_INVALID', 'browser action must be a nonempty argv array')
  }
  if (!SAFE_SESSION.test(sessionName)) {
    throw fail('ACTION_SESSION_INVALID', 'a pinned safe session name is required')
  }
  if (!isAbsolute(sessionOwnerDir) || normalize(sessionOwnerDir) !== sessionOwnerDir
      || parse(sessionOwnerDir).root === sessionOwnerDir) {
    throw fail('ACTION_SESSION_INVALID', 'session owner must be a normalized absolute directory')
  }
  if (argv.some(shellCompound)) {
    throw fail('ACTION_ARGV_UNSAFE', 'shell composition is forbidden')
  }
  if (argv.some((part) => /^(?:-s|--session)(?:=|$)/.test(part)
      || ['kill-all', 'close-all'].includes(part))) {
    throw fail('ACTION_ARGV_UNSAFE', 'session overrides and global browser shutdown are forbidden')
  }
  const command = argv.find((part) => ['eval', 'run-code'].includes(part))
  if (command) {
    throw fail('ACTION_ARGV_UNSAFE', 'scripted evaluation requires an approved parser')
  }
}

function frozenAuthority(input, state) {
  const authority = state?.browser_authority
  assertGatewayInput({ ...input, sessionName: authority?.session,
    sessionOwnerDir: authority?.session_owner_dir })
  if (typeof authority?.executable !== 'string' || authority.executable.length === 0
      || (input.browserCliPath !== undefined && input.browserCliPath !== authority.executable)
      || (input.sessionName !== undefined && input.sessionName !== authority.session)
      || (input.sessionOwnerDir !== undefined
        && input.sessionOwnerDir !== authority.session_owner_dir)) {
    throw fail('ACTION_GATEWAY_AUTHORITY_MISMATCH', 'caller differs from frozen browser authority')
  }
  return authority
}

const defaultInvoke = ({ bin, argv, cwd, timeoutMs }) => {
  const result = spawnSync(bin, argv, { cwd, timeout: timeoutMs, encoding: 'utf8' })
  return { status: result.status, stdout: result.stdout ?? '', stderr: result.stderr ?? '',
    error: result.error ?? null, signal: result.signal ?? null }
}

const invokeResult = async (invoke, request) => {
  try {
    return await invoke(request)
  } catch (error) {
    return { status: null, stdout: '', stderr: '', error }
  }
}

const timedOut = (result) => result?.error?.code === 'ETIMEDOUT'
  || (result?.status === null && result?.signal === 'SIGTERM')
const invocationOutcome = (result) => timedOut(result) ? 'timed_out'
  : result?.error ? 'spawn_failed' : result?.status === 0 ? 'succeeded' : 'nonzero_exit'
const invocationErrorCode = (result) => result?.error?.code ?? result?.error_code
  ?? (result?.error ? 'ERR_SPAWN_FAILED' : null)
const publicResult = (permit, result, extra = {}) => Object.freeze({
  status: result?.status ?? permit.exit_status ?? null,
  stdout: result?.stdout ?? '', stderr: result?.stderr ?? '',
  signal: result?.signal ?? permit.signal ?? null,
  error_code: invocationErrorCode(result) ?? permit.error_code ?? null,
  permit_sequence: permit.sequence, permit_outcome_digest: permit.permit_outcome_digest,
  checkpoint_sequence: permit.checkpoint_sequence, authority_digest: permit.authority_digest,
  outcome: permit.invocation_outcome, termination_request_state: permit.termination_request_state,
  termination_request_digest: permit.termination_request_digest ?? null,
  timed_out: permit.invocation_outcome === 'timed_out',
  overshoot_seconds: permit.overshoot_seconds ?? 0, ...extra })

const outcomeInput = (input, permit, timing, result, patch = {}) => ({ runDir: input.runDir,
  auxId: input.auxId, generation: input.generation, sequence: permit.sequence, ...timing,
  exitStatus: result?.status, signal: result?.signal,
  errorCode: invocationErrorCode(result), ...patch })
const terminationInput = (input, permit, overshootSeconds) => ({ runDir: input.runDir,
  auxId: input.auxId, generation: input.generation, reason: 'action_timeout',
  permitSequence: permit.sequence, overshootSeconds })
async function repairPendingReplay(input, permit) {
  if (permit.termination_request_state === 'requested') throw fail(
    'ACTION_INVOCATION_OUTCOME_PENDING', 'consumed permit remains under termination')
  if (typeof input.requestTermination !== 'function') throw fail(
    'ACTION_TERMINATION_ADAPTER_MISSING', 'in-flight action requires termination')
  const pending = ['pending', 'request_failed'].includes(permit.termination_request_state) ? permit
    : await recordActionPermitOutcome(outcomeInput(input, permit, {}, null, {
      invocationOutcome: null, terminationRequestState: 'pending',
    }))
  let request
  try {
    request = await input.requestTermination(terminationInput(input, pending, 0))
  } catch {
    await recordActionPermitOutcome(outcomeInput(input, pending, {}, null, {
      invocationOutcome: null, terminationRequestState: 'request_failed',
    }))
    throw fail('ACTION_INVOCATION_OUTCOME_PENDING', 'consumed permit has no durable outcome')
  }
  await recordActionPermitOutcome(outcomeInput(input, pending, {}, null, {
    invocationOutcome: null, terminationRequestState: 'requested',
    terminationRequestDigest: request.termination_request_digest,
  }))
  throw fail('ACTION_INVOCATION_OUTCOME_PENDING', 'consumed permit has no durable outcome')
}
async function repairReplay(input, permit) {
  if (!permit.invocation_outcome) return repairPendingReplay(input, permit)
  if (permit.invocation_outcome !== 'timed_out'
      || permit.termination_request_state === 'requested') return publicResult(permit, {})
  if (typeof input.requestTermination !== 'function') throw fail('ACTION_TERMINATION_ADAPTER_MISSING', 'timeout termination remains pending')
  const request = await input.requestTermination(terminationInput(input, permit, permit.overshoot_seconds))
  const timing = { completedAt: permit.completed_at, elapsedSeconds: permit.elapsed_seconds,
    timedOut: true, overshootSeconds: permit.overshoot_seconds }
  const repaired = await recordActionPermitOutcome(outcomeInput(input, permit, timing, permit, {
    invocationOutcome: 'timed_out', terminationRequestState: 'requested',
    terminationRequestDigest: request.termination_request_digest }))
  return publicResult(repaired, {})
}
async function refuse(input, permit, completedAt, reason) {
  const refused = await recordActionPermitOutcome(outcomeInput(input, permit, { completedAt,
    elapsedSeconds: 0, timedOut: false, overshootSeconds: 0 }, null, { refused: true,
    refusalReason: reason, invocationOutcome: 'refused', terminationRequestState: 'not_required' }))
  return publicResult(refused, {})
}
async function requestTimeout(input, permit, timing, result, outcome) {
  if (!timing.timedOut) return { outcome, warning: null }
  if (typeof input.requestTermination !== 'function') throw fail(
    'ACTION_TERMINATION_ADAPTER_MISSING', 'timeout is durable but termination was not requested')
  try {
    const request = await input.requestTermination(terminationInput(input, permit, timing.overshootSeconds))
    return { outcome: await recordActionPermitOutcome(outcomeInput(input, permit, timing, result, {
      invocationOutcome: 'timed_out', terminationRequestState: 'requested',
      terminationRequestDigest: request.termination_request_digest })), warning: null }
  } catch (error) {
    return { outcome: await recordActionPermitOutcome(outcomeInput(input, permit, timing, result, {
      invocationOutcome: 'timed_out', terminationRequestState: 'request_failed' })),
    warning: error?.message ?? String(error) }
  }
}
async function invokePermitted(input, permit, authority, startedAt, clock) {
  const refreshed = await readActionBudget(input.runDir, input.auxId, input.generation)
  if (JSON.stringify(frozenAuthority(input, refreshed)) !== JSON.stringify(authority)) throw fail(
    'ACTION_GATEWAY_AUTHORITY_MISMATCH', 'browser authority changed after permit')
  const remainingMs = Date.parse(refreshed.deadline) - startedAt
  if (remainingMs <= 0) return refuse(input, permit, startedAt, 'deadline_expired_before_invoke')
  const request = { bin: authority.executable, argv: [`-s=${authority.session}`, ...input.argv],
    cwd: authority.session_owner_dir, timeoutMs: Math.min(permit.timeout_seconds * 1000, remainingMs) }
  const result = await invokeResult(input.invoke ?? defaultInvoke, request), completedAt = clock()
  const elapsedSeconds = Math.max(0, (completedAt - startedAt) / 1000), didTimeout = timedOut(result)
  const timing = { completedAt, elapsedSeconds, timedOut: didTimeout,
    overshootSeconds: didTimeout ? Math.max(0, elapsedSeconds - permit.timeout_seconds) : 0 }
  const initial = await recordActionPermitOutcome(outcomeInput(input, permit, timing, result, {
    invocationOutcome: invocationOutcome(result), terminationRequestState: didTimeout ? 'pending' : 'not_required' }))
  const settled = await requestTimeout(input, permit, timing, result, initial)
  return publicResult(settled.outcome, result, settled.warning ? { termination_warning: settled.warning } : {})
}
export async function runAuxiliaryActionCli(input) {
  const clock = input.clock ?? Date.now, state = await readActionBudget(input.runDir, input.auxId, input.generation)
  const authority = frozenAuthority(input, state), startedAt = clock()
  const permit = await consumeActionPermit({ runDir: input.runDir, auxId: input.auxId,
    generation: input.generation, clock: () => startedAt, actionSequence: input.actionSequence,
    routeClaimDigest: input.routeClaimDigest })
  if (permit.replayed) return repairReplay(input, permit)
  if (permit.response_decision !== 'continue') return refuse(
    input, permit, clock(), `control_${permit.response_decision}`)
  return invokePermitted(input, permit, authority, startedAt, clock)
}
