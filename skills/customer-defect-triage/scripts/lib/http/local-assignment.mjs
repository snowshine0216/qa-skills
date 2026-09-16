import { assignableSnapshotRow } from './assignment-request.mjs'

const operatorsOf = (snapshot) => {
  const directory = snapshot?.operators
  if (Array.isArray(directory)) return directory
  if (Array.isArray(directory?.operators)) return directory.operators
  if (Array.isArray(directory?.operators?.operators)) return directory.operators.operators
  return []
}

const rosterOf = (snapshot) => (Array.isArray(snapshot?.roster) ? snapshot.roster : [])

const assignNoteOf = (value) => String(value ?? '').trim() || null

const namedAccount = (item) => item
  ? { accountId: item.accountId, displayName: item.displayName }
  : null

const invalidAssignBody = (body) => !body?.selectedAccountId
  || !body?.recordedOperatorAccountId
  || !body?.assignmentReason
  || !assignNoteOf(body.assignmentNote)

const originRefOf = (row, body) => body?.originProposalDecisionRef
  ?? row.assignmentCommand?.originProposalDecisionRef
  ?? row.originProposalDecisionRef
  ?? row.originProposalDecisionId
  ?? null

const assignedRow = (row, body, snapshot) => {
  const selected = rosterOf(snapshot).find((item) => item.accountId === body.selectedAccountId)
  const operator = operatorsOf(snapshot)
    .find((item) => item.accountId === body.recordedOperatorAccountId)
  const origin = originRefOf(row, body)
  return {
    ...row,
    currentAssignee: namedAccount(selected) ?? { accountId: body.selectedAccountId, displayName: null },
    sourceRevision: crypto.randomUUID(),
    assignmentCommand: {
      commandId: body.commandId ?? crypto.randomUUID(),
      selectedAccountId: body.selectedAccountId,
      state: 'completed',
      actionKind: body.actionKind ?? (row.assignmentCommand?.state === 'completed' ? 'reassign' : 'assign'),
      recordedOperator: namedAccount(operator),
      assignmentReason: body.assignmentReason,
      assignmentNote: assignNoteOf(body.assignmentNote),
      ...(origin ? { originProposalDecisionRef: origin } : {}),
    },
  }
}

export const createLocalAssignmentAdapter = ({ getSnapshot, setSnapshot }) => Object.freeze({
  assign: async ({ issueKey, body }) => {
    if (invalidAssignBody(body)) return { status: 400, body: { error: 'invalid' } }
    const snapshot = await getSnapshot()
    const rows = Array.isArray(snapshot?.rows) ? snapshot.rows : []
    if (!assignableSnapshotRow(rows, issueKey)) {
      return { status: 404, body: { error: 'not_found' } }
    }
    const next = {
      ...snapshot,
      rows: rows.map((row) => (row.issueKey === issueKey ? assignedRow(row, body, snapshot) : row)),
    }
    setSnapshot(next)
    return {
      status: 200,
      body: { issueKey, state: 'completed', selectedAccountId: body.selectedAccountId },
    }
  },
  repairAssignmentComment: async ({ issueKey, body }) => ({
    status: 200,
    body: { issueKey, state: 'completed', commandId: body?.commandId ?? null },
  }),
})

export const createT15ServeOptions = ({ readFile, projectionPath }) => {
  let snapshot = null
  const load = async () => snapshot ?? JSON.parse(await readFile(projectionPath, 'utf8'))
  const readProjection = async () => snapshot ?? (snapshot = await load())
  return {
    readProjection,
    assignmentAdapter: createLocalAssignmentAdapter({
      getSnapshot: async () => readProjection(),
      setSnapshot: (next) => {
        snapshot = next
      },
    }),
  }
}
