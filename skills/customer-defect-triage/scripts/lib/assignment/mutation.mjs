import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { ASSIGNMENT_MARKER, buildAssignmentComment } from './comment.mjs'
import { guardIssueWrite } from './lease.mjs'
import { hydrateObservation, isStaleSource, nextWritePlan, reconcileState } from './reconcile.mjs'
import { applyLateOriginal, hydrationsQualify, markTerminalPartial, withHydration } from './recovery.mjs'

export const CANONICAL_OUTPUT_ROOT = '/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage'

const call = (deps, name, ...args) => {
  const fn = deps[name] ?? deps.jira?.[name]
  return fn ? fn(deps.jiraConfig, ...args) : null
}

const serviceId = (deps) => deps.serviceAccountId ?? deps.jira?.serviceAccountId
const clock = (deps) => (deps.now ?? deps.jira?.now ?? (() => new Date().toISOString()))()

const flush = async (command, deps) => {
  if (deps.flushLedger) await deps.flushLedger(command)
  return command
}

const persist = (command, deps) => {
  deps.store?.put(command)
  return command
}

const observe = async (command, deps) => {
  const issue = await call(deps, 'getIssue', command.issueKey)
  const comments = await call(deps, 'getAllIssueComments', command.issueKey) ?? []
  return {
    issue,
    comments,
    observed: hydrateObservation({ command, issue, comments, serviceAccountId: serviceId(deps) }),
  }
}

const applyReceipt = (command, receipt, revision) => ({
  ...command,
  receipts: [...(command.receipts ?? []), { ...receipt, observedRevision: revision }],
})

const markWriteStarted = async (command, kind, deps) => {
  const next = applyReceipt(command, { kind, phase: 'remote_write_started' })
  persist(next, deps)
  await flush(next, deps)
  return next
}

const crashIfRequested = (deps, step) => {
  if (deps.crashAfter === step) {
    throw Object.assign(new Error(`crash after ${step} post`), { type: 'CRASH' })
  }
}

const writeOutcome = (kind, error) => {
  if (error?.type === 'TIMEOUT' || error?.status == null) {
    return { kind, accepted: false, outcome: 'outcome_uncertain' }
  }
  return { kind, accepted: false, outcome: 'failed', status: error.status }
}

const writeAssignee = async (command, deps) => {
  const started = await markWriteStarted(command, 'assignee', deps)
  await guardIssueWrite(started, deps)
  try {
    await call(deps, 'setAssignee', started.issueKey, started.selectedAccountId)
    crashIfRequested(deps, 'assignee')
    return { command: started, receipt: { kind: 'assignee', accountId: started.selectedAccountId, accepted: true } }
  } catch (error) {
    if (error?.type === 'CRASH') throw error
    return { command: started, receipt: writeOutcome('assignee', error) }
  }
}

const writeComment = async (command, deps) => {
  const started = await markWriteStarted(command, 'comment', deps)
  await guardIssueWrite(started, deps)
  try {
    const created = await call(deps, 'addComment', started.issueKey, buildAssignmentComment(started, ASSIGNMENT_MARKER))
    crashIfRequested(deps, 'comment')
    return { command: started, receipt: { kind: 'comment', id: created?.id, accepted: true } }
  } catch (error) {
    if (error?.type === 'CRASH') throw error
    return { command: started, receipt: writeOutcome('comment', error) }
  }
}

export const writeReviewBundle = async (command, { before, after, outputRoot }) => {
  const dir = join(outputRoot, 'gates/stage-6/eyeball/E1/assignment-evidence', command.commandId)
  await mkdir(dir, { recursive: true })
  const write = (name, value) => writeFile(join(dir, name), `${JSON.stringify(value, null, 2)}\n`)
  const snapshot = (issue) => ({
    issueKey: command.issueKey,
    assigneeAccountId: issue?.fields?.assignee?.accountId ?? null,
    sourceRevision: issue?.fields?.updated ?? null,
  })
  await write('manifest.json', {
    schemaVersion: 'customer-defect-triage/assignment-evidence/v1',
    commandId: command.commandId,
    payloadHash: command.payloadHash,
    actionKind: command.actionKind,
    issueKey: command.issueKey,
    selectedAccountId: command.selectedAccountId,
    completed: command.completed,
    state: command.state,
  })
  await write('jira-before.json', snapshot(before))
  await write('jira-after.json', snapshot(after))
  await write('receipts.json', { receipts: command.receipts ?? [] })
}

const finish = async (command, observed, before, deps) => {
  let next = withHydration(command, observed, clock(deps))
  const interval = deps.reconciliationIntervalMs ?? 60_000
  next = hydrationsQualify(next, clock(deps), interval)
    ? markTerminalPartial(next)
    : { ...next, ...reconcileState(next, observed) }
  if (next.completed && deps.outputRoot) {
    await writeReviewBundle(next, { before, after: { fields: { assignee: { accountId: observed.assignee }, updated: observed.revision } }, outputRoot: deps.outputRoot })
  }
  return persist(next, deps)
}

export const executeAssignmentWrites = async (command, deps = {}) => {
  const lateStart = applyLateOriginal(command, (await observe(command, deps)).observed)
  if (lateStart) return persist(lateStart, deps)
  if (command.resumable === false) {
    const { observed } = await observe(command, deps)
    return persist({ ...command, ...reconcileState(command, observed) }, deps)
  }
  let next = await flush(command, deps)
  const first = await observe(next, deps)
  if (isStaleSource(next, first.issue, first.observed)) {
    return persist({ ...next, status: 409, state: 'conflict', completed: false }, deps)
  }
  const plan = nextWritePlan(next, first.observed)
  if (plan.assign) {
    const written = await writeAssignee(next, deps)
    next = applyReceipt(written.command, written.receipt, first.observed.revision)
    persist(next, deps)
    const afterAssign = await observe(next, deps)
    if (!afterAssign.observed.assigneeMatches) {
      return persist({ ...next, ...reconcileState(next, afterAssign.observed) }, deps)
    }
  }
  const mid = await observe(next, deps)
  const commentPlan = nextWritePlan(next, mid.observed)
  if (commentPlan.comment) {
    const written = await writeComment(next, deps)
    next = applyReceipt(written.command, written.receipt, mid.observed.revision)
    if (written.receipt.outcome === 'outcome_uncertain') {
      next = { ...next, commentOutcome: 'outcome_uncertain', state: 'assigned_comment_pending', completed: false }
    } else if (written.receipt.outcome === 'failed') {
      next = { ...next, state: 'assigned_comment_pending', completed: false }
    }
    persist(next, deps)
  }
  const last = await observe(next, deps)
  return finish(next, last.observed, first.issue, deps)
}
