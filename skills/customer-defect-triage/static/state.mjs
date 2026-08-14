export const OPERATOR_KEY = 'customer-defect-triage.recorded-operator.v1'
export const OVERRIDE_REASONS = Object.freeze([
  ['domain_mismatch', 'Domain mismatch'],
  ['availability', 'Availability'],
  ['capacity', 'Capacity'],
  ['incorrect_team', 'Incorrect team'],
  ['other', 'Other'],
])

export const layoutOf = (width) => (width >= 1280 ? 'desktop' : width >= 621 ? 'medium' : 'narrow')

export const parseView = (search) => {
  const params = new URLSearchParams(search)
  const view = params.get('view')
  return {
    view: view === 'summary' || view === 'journal' ? view : 'live',
    q: params.get('q') || '',
    project: params.get('project') || '',
    priority: params.get('priority') || '',
    status: params.get('status') || '',
    updated: params.get('updated') || '',
    processing: params.get('processing') || 'live',
  }
}

export const toSearch = (state) => {
  const params = new URLSearchParams()
  if (state.view && state.view !== 'live') params.set('view', state.view)
  ;['q', 'project', 'priority', 'status', 'updated'].forEach((key) => {
    if (state[key]) params.set(key, state[key])
  })
  if (state.processing && state.processing !== 'live') params.set('processing', state.processing)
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

export const actionCopy = (row, selectedId) => {
  const command = row.assignmentCommand
  if (command?.state === 'requested') return { label: 'Assign & comment', disabled: true }
  const current = selectedId ?? command?.selectedAccountId ?? row.currentAssignee?.accountId
  if (command?.state === 'completed' && current === row.currentAssignee?.accountId) {
    return { label: 'Assigned', disabled: true }
  }
  if (command?.state === 'completed') return { label: 'Reassign & comment', disabled: false }
  return { label: 'Assign & comment', disabled: false }
}

export const needsOverride = (row, selectedId) => {
  const proposed = row.proposal?.proposedQePOC?.accountId
  return Boolean(proposed && selectedId && selectedId !== proposed)
}

export const formatWhen = (value) => {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleString()
}
