export const OPERATOR_KEY = 'customer-defect-triage.recorded-operator.v1'
export const OVERRIDE_REASONS = Object.freeze([
  ['domain_mismatch', 'Domain mismatch'],
  ['availability', 'Availability'],
  ['capacity', 'Capacity'],
  ['incorrect_team', 'Incorrect team'],
  ['other', 'Other'],
])

export const JOURNAL_KEYS = Object.freeze(['issue', 'eventType', 'operator', 'timeFrom', 'timeTo'])

export const layoutOf = (width) => (width >= 1280 ? 'desktop' : width >= 621 ? 'medium' : 'narrow')

export const parseView = (search) => {
  const params = new URLSearchParams(search)
  const view = params.get('view')
  return {
    view: view === 'summary' || view === 'journal' || view === 'no-progress' ? view : 'live',
    q: params.get('q') || '',
    project: params.get('project') || '',
    priority: params.get('priority') || '',
    status: params.get('status') || '',
    updated: params.get('updated') || '',
    processing: params.get('processing') || 'all',
    category: params.get('category') || '',
    date: params.get('date') || '',
    qe: params.get('qe') || '',
    ...Object.fromEntries(JOURNAL_KEYS.map((key) => [key, params.get(key) || ''])),
  }
}

export const toSearch = (state) => {
  const params = new URLSearchParams()
  if (state.view && state.view !== 'live') params.set('view', state.view)
  ;['q', 'project', 'priority', 'status', 'updated', 'category', 'date', 'qe', ...JOURNAL_KEYS].forEach((key) => {
    if (state[key]) params.set(key, state[key])
  })
  if (state.processing && state.processing !== 'all') params.set('processing', state.processing)
  const encoded = params.toString()
  return encoded ? `?${encoded}` : ''
}

export const readOperator = () => {
  try {
    return JSON.parse(localStorage.getItem(OPERATOR_KEY) ?? 'null')
  } catch {
    return null
  }
}

export const writeOperator = (value) => {
  if (!value) {
    localStorage.removeItem(OPERATOR_KEY)
    return
  }
  localStorage.setItem(OPERATOR_KEY, JSON.stringify({
    accountId: value.accountId,
    operatorDirectoryVersion: value.operatorDirectoryVersion,
  }))
}

export const resolveOperator = (stored, directory) => {
  if (!stored?.accountId) return null
  const match = (directory?.operators ?? []).find((row) => row.accountId === stored.accountId)
  if (!match || stored.operatorDirectoryVersion !== directory.version) return null
  return {
    accountId: match.accountId,
    displayName: match.displayName,
    operatorDirectoryVersion: directory.version,
  }
}

export const comparisonCopy = (row) => {
  const selected = row.assignmentCommand?.selectedAccountId
  const proposed = row.proposal?.proposedQePOC?.accountId
  if (row.assignmentCommand?.state !== 'completed' || !selected) return null
  if (!proposed) return 'Human selected · No AI proposal'
  return selected === proposed ? 'AI proposed · Human assigned' : 'Human assigned a different QE'
}

export const actionCopy = (row) => {
  const command = row.assignmentCommand
  if (command?.state === 'requested') return { label: 'Assign & comment', disabled: true }
  if (command?.state === 'completed') return { label: 'Reassign & comment', disabled: false }
  return { label: 'Assign & comment', disabled: false }
}

export const assignmentReasonOf = (value) =>
  OVERRIDE_REASONS.some(([code]) => code === value) ? value : null

export const assignNoteOf = (value) => String(value ?? '').trim() || null

export const canSubmitAssign = ({ actorId, selectedAccountId, assignmentReason, assignmentNote }) =>
  Boolean(actorId && selectedAccountId && assignmentReason && assignNoteOf(assignmentNote))

export const reasonLabel = (code) =>
  OVERRIDE_REASONS.find(([value]) => value === code)?.[1] ?? code ?? ''

export const defaultAssignTarget = (row, draft) =>
  row?.proposal?.proposedQePOC?.accountId
    || draft?.selectedAccountId
    || row?.assignmentCommand?.selectedAccountId
    || ''

export const assignmentReasonCopy = (command) => {
  const code = command?.assignmentReason ?? command?.overrideReason
  if (!code) return ''
  const label = reasonLabel(code)
  const note = String(command?.assignmentNote ?? '').trim()
  return note ? `${label} · ${note}` : label
}

export const needsOverride = (row, selectedId) => {
  const proposed = row.proposal?.proposedQePOC?.accountId
  if (!proposed || !selectedId || selectedId === proposed) return false
  if (row.disposition === 'human_review_required') return false
  if (String(row.proposal?.copy ?? '').startsWith('No proposal')) return false
  return true
}

export const mutationAnnouncement = (status, issueKey, kind = 'assign') => {
  const noun = kind === 'repair' ? 'repair' : 'assignment'
  if (status === 200) return { reload: true, tone: 'pending-confirm', message: null }
  if (status === 202) {
    return { reload: false, tone: 'reconciling', message: `Reconciling ${noun} for ${issueKey}` }
  }
  if (status === 409) {
    return { reload: false, tone: 'stale', message: `Stale revision for ${issueKey}` }
  }
  const label = kind === 'repair' ? 'Repair' : 'Assignment'
  return { reload: false, tone: 'error', message: `${label} error for ${issueKey}` }
}

export const successAnnouncement = (row, selectedAccountId, issueKey) => (
  row?.currentAssignee?.accountId === selectedAccountId
    ? `Assigned ${issueKey}`
    : `Reconciling assignment for ${issueKey}`
)

export const selectedAccountOf = (row, draft) =>
  draft?.selectedAccountId || row.assignmentCommand?.selectedAccountId || ''

export const assignControls = ({ row, draft, roster }) => {
  const selected = selectedAccountOf(row, draft)
  const action = actionCopy(row)
  const policy = row.assignmentPolicy ?? { allowed: true, reason: null, code: null }
  const eligible = (roster ?? []).some((item) => item.accountId === selected)
  const override = needsOverride(row, selected)
  return {
    label: action.label,
    selected,
    disabled: !policy.allowed || action.disabled,
    reason: policy.allowed ? null : policy.reason,
    code: policy.allowed ? null : policy.code,
    override,
    selectDisabled: !policy.allowed || row.assignmentCommand?.state === 'requested',
    eligible,
  }
}

export const assignBody = (row, {
  selectedAccountId, overrideReason, operator, commandId, assignmentReason, assignmentNote,
}) => {
  const reason = assignmentReasonOf(assignmentReason)
  const note = assignNoteOf(assignmentNote)
  if (!operator?.accountId || !selectedAccountId || !reason || !note) return null
  const priorCommandId = row.assignmentCommand?.commandId
  const reassign = row.assignmentCommand?.state === 'completed' && Boolean(priorCommandId)
  const shared = {
    selectedAccountId,
    expectedSourceRevision: row.sourceRevision,
    recordedOperatorAccountId: operator.accountId,
    operatorDirectoryVersion: operator.operatorDirectoryVersion,
    commandId,
    assignmentReason: reason,
    assignmentNote: note,
    overrideReason: needsOverride(row, selectedAccountId)
      ? overrideReason ?? reason
      : null,
  }
  if (!reassign) {
    return { ...shared, actionKind: 'assign', proposalDecisionFingerprint: row.proposalDecisionFingerprint }
  }
  return {
    ...shared,
    actionKind: 'reassign',
    priorCommandId,
    originProposalDecisionRef: row.assignmentCommand.originProposalDecisionRef
      ?? row.originProposalDecisionRef
      ?? row.proposalDecisionFingerprint,
  }
}

export const formatWhen = (value) => {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleString()
}
