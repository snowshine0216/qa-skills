import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { ASSIGNMENT_MARKER, buildAssignmentComment } from './comment.mjs'
import { assertIssueFence } from './lease.mjs'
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

const guardFence = async (command, deps) => {
  if (deps.outputDir && deps.fenceToken) {
    await assertIssueFence({
      outputDir: deps.outputDir, issueKey: command.issueKey, fenceToken: deps.fenceToken, deps,
    })
  }
}

const writeAssignee = async (command, deps) => {
  await flush(command, deps)
  await guardFence(command, deps)
  try {
    await call(deps, 'setAssignee', command.issueKey, command.selectedAccountId)
    return { kind: 'assignee', accountId: command.selectedAccountId, accepted: true }
  } catch (error) {
    return { kind: 'assignee', accepted: false, status: error?.status, outcome: 'failed' }
  }
}

const writeComment = async (command, deps) => {
  await flush(command, deps)
  await guardFence(command, deps)
  try {
    const created = await call(deps, 'addComment', command.issueKey, buildAssignmentComment(command, ASSIGNMENT_MARKER))
    return { kind: 'comment', id: created?.id, accepted: true }
  } catch (error) {
    if (error?.type === 'TIMEOUT' || error?.status == null) {
      return { kind: 'comment', accepted: false, outcome: 'outcome_uncertain' }
    }
    return { kind: 'comment', accepted: false, outcome: 'failed', status: error.status }
  }
}

const applyReceipt = (command, receipt, revision) => ({
  ...command,
  receipts: [...(command.receipts ?? []), { ...receipt, observedRevision: revision }],
})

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
    const receipt = await writeAssignee(next, deps)
    next = applyReceipt(next, receipt, first.observed.revision)
    const afterAssign = await observe(next, deps)
    if (!afterAssign.observed.assigneeMatches) {
      return persist({ ...next, ...reconcileState(next, afterAssign.observed) }, deps)
    }
  }
  const mid = await observe(next, deps)
  const commentPlan = nextWritePlan(next, mid.observed)
  if (commentPlan.comment) {
    const receipt = await writeComment(next, deps)
    if (receipt.outcome === 'outcome_uncertain') {
      next = { ...next, commentOutcome: 'outcome_uncertain', state: 'assigned_comment_pending', completed: false }
    } else if (receipt.outcome === 'failed') {
      next = { ...next, state: 'assigned_comment_pending', completed: false }
    } else {
      next = applyReceipt(next, receipt, mid.observed.revision)
    }
  }
  const last = await observe(next, deps)
  return finish(next, last.observed, first.issue, deps)
}
