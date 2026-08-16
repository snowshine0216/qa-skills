import { assignBody, assignControls, canSubmitAssign, defaultAssignTarget } from './state.mjs'

export const fieldOf = (dialog, name) => dialog?.querySelector(`[data-field="${name}"]`)

export const actorFromDirectory = (accountId, directory) => {
  const match = (directory?.operators ?? []).find((item) => item.accountId === accountId)
  if (!match) return null
  return {
    accountId: match.accountId,
    displayName: match.displayName,
    operatorDirectoryVersion: directory.version,
  }
}

export const syncAssignSubmit = (dialog) => {
  const submit = dialog?.querySelector('[data-action="submit-assign"]')
  if (!submit) return
  submit.disabled = !canSubmitAssign({
    actorId: fieldOf(dialog, 'assign-actor')?.value,
    selectedAccountId: fieldOf(dialog, 'assign-target')?.value,
    assignmentReason: fieldOf(dialog, 'assign-reason')?.value,
    assignmentNote: fieldOf(dialog, 'assign-note')?.value,
  })
}

export const fillAssignFields = (dialog, values) => {
  const actor = fieldOf(dialog, 'assign-actor')
  const target = fieldOf(dialog, 'assign-target')
  const reason = fieldOf(dialog, 'assign-reason')
  const note = fieldOf(dialog, 'assign-note')
  if (actor) actor.value = values.actorId ?? ''
  if (target) target.value = values.selectedAccountId ?? ''
  if (reason) reason.value = values.assignmentReason ?? ''
  if (note) note.value = values.assignmentNote ?? ''
  syncAssignSubmit(dialog)
}

export const openAssignDialog = ({ dialog, row, draft, operator, roster }) => {
  const controls = assignControls({ row, operator, draft, roster })
  if (!dialog || !row || controls.disabled) return false
  dialog.dataset.issue = row.issueKey
  fillAssignFields(dialog, {
    actorId: operator?.accountId ?? '',
    selectedAccountId: defaultAssignTarget(row, draft),
    assignmentReason: draft?.assignmentReason ?? '',
    assignmentNote: draft?.assignmentNote ?? '',
  })
  dialog.showModal()
  return true
}

export const closeAssignChrome = (event) => {
  const dialog = event.target.closest('dialog')
  if (event.target === dialog) {
    dialog.close()
    return true
  }
  if (event.target.closest('[data-action="close-latest-status"], [data-action="close-assign"]')) {
    event.target.closest('dialog')?.close()
    return true
  }
  return Boolean(event.target.closest('[data-action="submit-assign"]'))
}

export const assignPayload = ({ dialog, row, directory }) => {
  const operator = actorFromDirectory(fieldOf(dialog, 'assign-actor')?.value, directory)
  return assignBody(row, {
    selectedAccountId: fieldOf(dialog, 'assign-target')?.value ?? '',
    assignmentReason: fieldOf(dialog, 'assign-reason')?.value ?? '',
    assignmentNote: fieldOf(dialog, 'assign-note')?.value ?? '',
    operator,
    commandId: crypto.randomUUID(),
  })
}
