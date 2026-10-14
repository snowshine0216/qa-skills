import { randomUUID } from 'node:crypto'
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { canonicalLeanJson, sha256Bytes } from '../../../../../lib/canonical-json.mjs'
import { readJson, writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { withCommitLock } from '../unit-commit/commitLock.mjs'
const pathFor = (runDir) => join(runDir, 'control', 'findings_sync_queue.json')
const PROCESS_WORKER = Object.freeze({ pid: process.pid, token: randomUUID() }), SHA256 = /^[a-f0-9]{64}$/
async function updateQueue(runDir, update, commitClaim) {
  return withCommitLock(runDir, async () => {
    const current = await readJson(pathFor(runDir), { intents: [] })
    const next = update(current)
    await writeJsonAtomic(pathFor(runDir), next.queue)
    return next.value
  }, { claim: commitClaim })
}
function baseIntent(input) {
  if (!SHA256.test(input.source_digest ?? '') || !Number.isInteger(input.generation)) {
    throw new Error('FINDINGS_SYNC_IDENTITY_INVALID: source digest and generation are required')
  }
  const root_intent_id = `sync-${sha256Bytes(canonicalLeanJson(input)).slice(0, 24)}`
  return { ...input, root_intent_id }
}
function attemptIntent(base, attempt, previousIntentId = null) {
  return {
    ...base, intent_id: `${base.root_intent_id}-attempt-${attempt}`, attempt,
    previous_intent_id: previousIntentId, status: 'pending', process_identity: null,
    warning: null,
  }
}
export async function enqueueFindingsSync(runDir, input, { commitClaim } = {}) {
  const base = baseIntent(input)
  await mkdir(join(runDir, 'control'), { recursive: true })
  return updateQueue(runDir, (queue) => {
    const existing = queue.intents.find((item) => item.root_intent_id === base.root_intent_id)
    const intent = existing ?? attemptIntent(base, 1)
    return { queue: existing ? queue : { intents: [...queue.intents, intent] }, value: intent }
  }, commitClaim)
}
function replaceIntent(queue, replacement) {
  return { intents: queue.intents.map((item) => (
    item.intent_id === replacement.intent_id ? replacement : item
  )) }
}
function publishIfCurrent(latest, running, replacement) {
  const current = latest.intents.find((item) => item.intent_id === running.intent_id)
  const exact = current?.status === 'running'
    && current.source_digest === running.source_digest
    && current.generation === running.generation
    && current.attempt === running.attempt
    && current.process_identity?.supervisor_pid === running.process_identity?.supervisor_pid
    && current.process_identity?.supervisor_token === running.process_identity?.supervisor_token
    && current.process_identity?.child_token === running.process_identity?.child_token
    && current.process_identity?.child_pid === running.process_identity?.child_pid
  if (!exact) return { queue: latest, value: { ...running, status: 'needs_attention' } }
  return { queue: replaceIntent(latest, replacement), value: replacement }
}
export function retryFindingsSyncIntent(runDir, intentId) {
  return updateQueue(runDir, (queue) => {
    const current = queue.intents.find((item) => item.intent_id === intentId)
    if (!current || current.status !== 'needs_attention') {
      return { queue, value: current ?? { status: 'missing' } }
    }
    const newer = queue.intents.find((item) => item.root_intent_id === current.root_intent_id
      && item.attempt > current.attempt)
    if (newer) return { queue, value: newer }
    const supervisor = processState(current.process_identity, 'supervisor')
    const child = processState(current.process_identity, 'child')
    if (supervisor !== 'gone' || child !== 'gone') {
      const warning = supervisor === 'alive' || child === 'alive'
        ? 'FINDINGS_SYNC_PROCESS_STILL_LIVE' : 'FINDINGS_SYNC_OWNERSHIP_UNCERTAIN'
      const blocked = { ...current, retry_blocked_reason: warning }
      return { queue: replaceIntent(queue, blocked), value: blocked }
    }
    const retryBase = {
      source_digest: current.source_digest, unit_id: current.unit_id,
      generation: current.generation, root_intent_id: current.root_intent_id,
      ...(current.strategy_test_run_dir ? { strategy_test_run_dir: current.strategy_test_run_dir } : {}),
      ...(current.repo_root ? { repo_root: current.repo_root } : {}),
    }
    const next = attemptIntent(retryBase, current.attempt + 1, current.intent_id)
    return { queue: { intents: [...queue.intents, next] }, value: next }
  })
}
function sameWorker(identity, worker) {
  return identity?.supervisor_pid === worker.pid && identity?.supervisor_token === worker.token
}
export const isFindingsSyncProcessAlive = (identity, role = 'child') => processState(identity, role) !== 'gone'
function processReference(identity, role) {
  if (role === 'supervisor') return {
    pid: identity?.supervisor_pid ?? identity?.owner_pid,
    token: identity?.supervisor_token ?? identity?.owner_token, started: true,
  }
  const childStarted = identity && Object.hasOwn(identity, 'child_started')
    ? identity.child_started : identity?.pid != null
  return {
    pid: identity?.child_pid ?? identity?.pid,
    token: identity?.child_token ?? identity?.token, started: childStarted,
  }
}
function processState(identity, role) {
  const { pid, token, started } = processReference(identity, role)
  if (role === 'child' && started === false) return 'gone'
  if (!Number.isInteger(pid) || pid < 1 || !token) return 'unknown'
  try {
    process.kill(pid, 0)
    return 'alive'
  } catch (error) {
    return error.code === 'ESRCH' ? 'gone' : 'unknown'
  }
}
function claimNext(queue, workerIdentity) {
  const pending = queue.intents.find((item) => item.status === 'pending')
  if (pending) {
    const competing = queue.intents.find((item) => item.status === 'running'
      && item.strategy_test_run_dir === pending.strategy_test_run_dir)
    if (competing) return { queue, value: { claimed: false,
      reconcile: !sameWorker(competing.process_identity, workerIdentity), record: competing } }
    const running = { ...pending, status: 'running', process_identity: {
      supervisor_pid: workerIdentity.pid, supervisor_token: workerIdentity.token,
      child_pid: null, child_token: randomUUID(), child_started: null,
    } }
    return { queue: replaceIntent(queue, running), value: { claimed: true, record: running } }
  }
  const running = queue.intents.find((item) => item.status === 'running')
  if (!running) return { queue, value: { claimed: false,
    record: queue.intents.at(-1) ?? { status: 'idle' } } }
  if (sameWorker(running.process_identity, workerIdentity)) {
    return { queue, value: { claimed: false, record: running } }
  }
  return { queue, value: { claimed: false, reconcile: true, record: running } }
}
function reconcileIfCurrent(queue, running, isProcessAlive) {
  const current = queue.intents.find((item) => item.intent_id === running.intent_id)
  if (current?.status !== 'running'
      || current.process_identity?.supervisor_token
        !== running.process_identity?.supervisor_token) {
    return { queue, value: current ?? running }
  }
  const probe = (role) => isProcessAlive
    ? (isProcessAlive(current.process_identity, role) ? 'alive' : 'gone')
    : processState(current.process_identity, role)
  const supervisor = probe('supervisor')
  const child = probe('child')
  if (supervisor === 'alive') return { queue, value: current }
  if (child === 'alive') {
    const orphan = { ...current, warning: 'FINDINGS_SYNC_ORPHAN_CHILD_LIVE' }
    return { queue: replaceIntent(queue, orphan), value: orphan }
  }
  if (supervisor === 'gone' && child === 'gone') {
    const failed = { ...current, status: 'needs_attention',
      warning: 'FINDINGS_SYNC_SUPERVISOR_EXITED' }
    return { queue: replaceIntent(queue, failed), value: failed }
  }
  const uncertain = { ...current, warning: 'FINDINGS_SYNC_OWNERSHIP_UNCERTAIN' }
  return { queue: replaceIntent(queue, uncertain), value: uncertain }
}
export async function serviceFindingsSyncIntents(runDir, {
  launch, workerIdentity = PROCESS_WORKER, isProcessAlive }) {
  const claim = await updateQueue(runDir, (queue) => claimNext(queue, workerIdentity))
  if (!claim.claimed && !claim.reconcile) return claim.record
  if (!claim.claimed) {
    return updateQueue(runDir, (queue) => reconcileIfCurrent(queue, claim.record, isProcessAlive))
  }
  let running = claim.record
  try {
    const operation = launch({ ...running, child_token: running.process_identity.child_token })
    const settled = Promise.resolve(operation).then(
      (result) => ({ result }), (error) => ({ error }),
    )
    if (Number.isInteger(operation?.identity?.pid)) {
      if (operation.identity.token !== running.process_identity.child_token) {
        throw new Error('FINDINGS_SYNC_CHILD_IDENTITY_MISMATCH')
      }
      running = { ...running, process_identity: {
        ...running.process_identity, child_pid: operation.identity.pid, child_started: true,
        child_started_at: operation.identity.started_at,
      } }
      await updateQueue(runDir, (latest) => publishIfCurrent(latest, claim.record, running))
    }
    const outcome = await settled
    if (outcome.error) throw outcome.error
    const { result } = outcome
    if (result?.ok !== true) {
      const kind = result?.ok === false ? 'REPORTED_FAILURE' : 'MALFORMED_RESULT'
      throw new Error(`SYNC_FINDINGS_${kind}${result?.ok === false ? `: ${JSON.stringify(result.error ?? result)}` : ''}`)
    }
    const completed = { ...running, status: 'completed', result,
      completed_source_digest: running.source_digest }
    return updateQueue(runDir, (latest) => publishIfCurrent(latest, running, completed))
  } catch (error) {
    const childNeverStarted = !Number.isInteger(running.process_identity?.child_pid)
      && /^SYNC_FINDINGS_(SPAWN|OUTPUT_OPEN)_ERROR/.test(error.message)
    const processIdentity = childNeverStarted
      ? { ...running.process_identity, child_started: false } : running.process_identity
    const failed = { ...running, process_identity: processIdentity, status: 'needs_attention', warning: error.message }
    return updateQueue(runDir, (latest) => publishIfCurrent(latest, running, failed))
  }
}
