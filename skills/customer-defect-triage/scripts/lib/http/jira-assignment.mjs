import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import * as jiraClient from '../../../../../lib/jira/client.mjs'
import directoryDoc from '../../../config/operator-directory.json' with { type: 'json' }
import liveRosterDoc from '../../../config/live-eligible-roster.json' with { type: 'json' }
import approvalDoc from '../../../../../docs/handoffs/evidence/s6/E2/operator-directory.json' with { type: 'json' }
import { createAssignmentCommand, repairAssignmentComment } from '../assignment/command.mjs'
import { appendOutcome } from '../assignment/outcomes.mjs'
import { loadLiveEligibleRoster } from '../owner/liveRoster.mjs'
import {
  assignedRow, assignableSnapshotRow, invalidAssignBody, journalEventOf, liveRevisionOf,
  mentionNamesOf, prepareAssignRow, projectionsOf, refreshRowFromIssue, requestOf,
} from './assignment-request.mjs'
import { appendAssignmentJournal, withAssignmentJournal } from './assignment-journal.mjs'
import { mapAssignmentStatus } from './mutations.mjs'

const isCompleted = (result) =>
  result?.completed === true || result?.state === 'completed' || result?.state === 'confirmed'

const isConflict = (result) => result?.status === 409 || result?.stale || result?.conflict

const clockOf = (deps) => (deps.now ?? (() => new Date().toISOString()))()

const readIssue = (deps, issueKey) => jiraFrom(deps).getIssue(configOf(deps), issueKey)

const assignedSnapshot = ({ snapshot, rows, issueKey, body, result, prepared, after, at }) => {
  const completed = isCompleted(result)
  const sourceRevision = liveRevisionOf(after) ?? prepared.sourceRevision
  const nextRow = completed
    ? { ...assignedRow(prepared, body, snapshot, result), sourceRevision }
    : refreshRowFromIssue(prepared, after, snapshot)
  return {
    ...snapshot,
    rows: rows.map((item) => (item.issueKey === issueKey ? nextRow : item)),
    ...(completed
      ? { journal: [...(snapshot.journal ?? []), journalEventOf(prepared, body, snapshot, result, at)] }
      : {}),
  }
}

const persistCompletedJournal = async (deps, event) => {
  if (!deps.outputDir || !event) return
  try {
    await appendAssignmentJournal(deps.outputDir, event, deps)
  } catch {
    // Jira already committed; RAM snapshot still carries the event.
  }
}

const persistAssignResult = async ({ deps, snapshot, rows, issueKey, body, result, prepared }) => {
  if (!isCompleted(result) && !isConflict(result)) return
  const at = clockOf(deps)
  const event = isCompleted(result)
    ? journalEventOf(prepared, body, snapshot, result, at)
    : null
  await persistCompletedJournal(deps, event)
  deps.setSnapshot(assignedSnapshot({
    snapshot, rows, issueKey, body, result, prepared,
    after: await readIssue(deps, issueKey),
    at,
  }))
}

const memoryStore = () => {
  const records = new Map()
  return {
    get: (id) => records.get(id) ?? null,
    put: (record) => {
      records.set(record.commandId, record)
      return record
    },
    all: () => [...records.values()],
  }
}

const defaultDirectoryBytes = () => readFileSync(
  fileURLToPath(new URL('../../../config/operator-directory.json', import.meta.url)),
  'utf8',
)

const jiraFrom = (deps) => ({
  setAssignee: deps.jira?.setAssignee ?? deps.setAssignee ?? jiraClient.setAssignee,
  addComment: deps.jira?.addComment ?? deps.addComment ?? jiraClient.addComment,
  getIssue: deps.jira?.getIssue ?? deps.getIssue ?? jiraClient.getIssue,
  getAllIssueComments: deps.jira?.getAllIssueComments ?? deps.getAllIssueComments ?? jiraClient.getAllIssueComments,
})

const configOf = (deps) => {
  if (deps.jiraConfig ?? deps.jira?.jiraConfig) return deps.jiraConfig ?? deps.jira.jiraConfig
  const getConfig = deps.getJiraConfig ?? deps.jira?.getJiraConfig ?? jiraClient.getJiraConfig
  return typeof getConfig === 'function' ? getConfig() : undefined
}

export const createJiraAssignmentAdapter = (deps) => {
  const store = deps.store ?? memoryStore()
  let journal = []
  const recordOutcome = deps.appendOutcome ?? ((entry) => {
    journal = appendOutcome(journal, entry)
  })
  const createCommand = deps.createCommand ?? createAssignmentCommand
  const commandDeps = async () => {
    const jiraConfig = configOf(deps)
    const myself = deps.getMyself
      ?? (async (config) => jiraClient.jiraRequest(config, 'GET', '/rest/api/3/myself'))
    const serviceAccountId = deps.serviceAccountId ?? (await myself(jiraConfig))?.accountId
    if (!serviceAccountId) {
      throw new Error('Jira service account id is required for assignment comments')
    }
    return {
      directory: deps.directory ?? directoryDoc,
      approval: deps.approval ?? approvalDoc,
      directoryBytes: deps.directoryBytes ?? defaultDirectoryBytes(),
      rosterPolicy: deps.rosterPolicy,
      store,
      appendOutcome: recordOutcome,
      serviceAccountId,
      outputDir: deps.outputDir ?? mkdtempSync(join(tmpdir(), 'cdt-assign-')),
      now: deps.now ?? (() => new Date().toISOString()),
      pid: deps.pid ?? process.pid,
      ownerId: deps.ownerId ?? 'customer-defect-triage-http',
      isProcessAlive: deps.isProcessAlive ?? ((pid) => pid === (deps.pid ?? process.pid)),
      jiraConfig,
      ...jiraFrom(deps),
    }
  }
  return Object.freeze({
    assign: async ({ issueKey, body }) => {
      if (invalidAssignBody(body)) return { status: 400, body: { error: 'invalid' } }
      const snapshot = await deps.getSnapshot()
      const rows = Array.isArray(snapshot?.rows) ? snapshot.rows : []
      const row = assignableSnapshotRow(rows, issueKey)
      if (!row) return { status: 404, body: { error: 'not_found' } }
      const prepared = prepareAssignRow(row, body, await readIssue(deps, issueKey))
      const result = await createCommand(
        requestOf(issueKey, prepared.body, mentionNamesOf(snapshot, deps.rosterPolicy), prepared.row),
        projectionsOf(prepared.row),
        await commandDeps(),
      )
      await persistAssignResult({ deps, snapshot, rows, issueKey, body, result, prepared: prepared.row })
      return {
        status: mapAssignmentStatus(result),
        body: {
          issueKey,
          state: result.state,
          selectedAccountId: result.selectedAccountId ?? body.selectedAccountId,
        },
      }
    },
    repairAssignmentComment: async ({ issueKey, body }) => {
      const result = await (deps.repairCommand ?? repairAssignmentComment)({
        commandId: body?.commandId,
        recoveryCommandId: body?.recoveryCommandId ?? body?.commandId,
        operatorAccountId: body?.recordedOperatorAccountId,
        directoryVersion: body?.operatorDirectoryVersion,
        accountId: body?.recordedOperatorAccountId,
      }, await commandDeps())
      return {
        status: mapAssignmentStatus(result),
        body: { issueKey, state: result.state ?? 'completed', commandId: body?.commandId ?? null },
      }
    },
  })
}

export const createT15JiraServeOptions = ({ readFile, projectionPath, liveRoster, ...deps }) => {
  let snapshot = null
  const load = async () => withAssignmentJournal(
    JSON.parse(await readFile(projectionPath, 'utf8')),
    deps.outputDir,
    deps,
  )
  const readProjection = async () => snapshot ?? (snapshot = await load())
  return {
    outputDir: deps.outputDir,
    readProjection,
    assignmentAdapter: createJiraAssignmentAdapter({
      ...deps,
      rosterPolicy: deps.rosterPolicy ?? loadLiveEligibleRoster(liveRoster ?? liveRosterDoc),
      getSnapshot: async () => readProjection(),
      setSnapshot: (next) => { snapshot = next },
    }),
  }
}
