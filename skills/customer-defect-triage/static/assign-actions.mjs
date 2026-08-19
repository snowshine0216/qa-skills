import { assignBody, assignControls, canSubmitAssign, defaultAssignTarget } from './state.mjs'

const BUSY_FIELDS = ['assign-actor', 'assign-target', 'assign-reason', 'assign-note']

export const fieldOf = (dialog, name) => dialog?.querySelector(`[data-field="${name}"]`)

export const isAssignDialogBusy = (dialog) => dialog?.dataset.busy === 'true'

export const actorFromDirectory = (accountId, directory) => {
  const match = (directory?.operators ?? []).find((item) => item.accountId === accountId)
  if (!match) return null
  return {
    accountId: match.accountId,
    displayName: match.displayName,
    operatorDirectoryVersion: directory.version,
  }
}

const setAssignControlsDisabled = (dialog, disabled) => {
  for (const name of BUSY_FIELDS) {
    const node = fieldOf(dialog, name)
    if (node) node.disabled = disabled
  }
  const close = dialog.querySelector('[data-action="close-assign"]')
  if (close) close.disabled = disabled
}

export const setAssignDialogBusy = (dialog, busy) => {
  if (!dialog) return
  if (busy) dialog.dataset.busy = 'true'
  else delete dialog.dataset.busy
  dialog.setAttribute('aria-busy', busy ? 'true' : 'false')
  setAssignControlsDisabled(dialog, busy)
  const submit = dialog.querySelector('[data-action="submit-assign"]')
  if (submit) submit.textContent = busy ? 'Commenting' : 'Assign & comment'
  if (busy && submit) submit.disabled = true
  if (!busy) syncAssignSubmit(dialog)
}

export const guardAssignCancel = (event) => {
  if (!isAssignDialogBusy(event.target)) return false
  event.preventDefault()
  return true
}

export const runAssignWhileBusy = async (dialog, run) => {
  setAssignDialogBusy(dialog, true)
  try {
    return await run()
  } finally {
    setAssignDialogBusy(dialog, false)
  }
}

export const syncAssignSubmit = (dialog) => {
  const submit = dialog?.querySelector('[data-action="submit-assign"]')
  if (!submit) return
  if (isAssignDialogBusy(dialog)) {
    submit.disabled = true
    return
  }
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

export function createCommandId(webCrypto = globalThis.crypto) {
  if (typeof webCrypto?.randomUUID === 'function') return webCrypto.randomUUID()
  const bytes = Uint8Array.from(webCrypto.getRandomValues(new Uint8Array(16)), (value, index) => {
    if (index === 6) return (value & 0x0f) | 0x40
    if (index === 8) return (value & 0x3f) | 0x80
    return value
  })
  const hex = [...bytes].map((value) => value.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

export const closeAssignChrome = (event) => {
  const dialog = event.target.closest('dialog')
  if (event.target === dialog) {
    if (!isAssignDialogBusy(dialog)) dialog.close()
    return true
  }
  if (event.target.closest('[data-action="close-latest-status"], [data-action="close-assign"]')) {
    if (!isAssignDialogBusy(dialog)) event.target.closest('dialog')?.close()
    return true
  }
  return Boolean(event.target.closest('[data-action="submit-assign"]'))
}

export const assignPayload = ({ dialog, row, directory, createId = createCommandId, commandId }) => {
  const operator = actorFromDirectory(fieldOf(dialog, 'assign-actor')?.value, directory)
  return assignBody(row, {
    selectedAccountId: fieldOf(dialog, 'assign-target')?.value ?? '',
    assignmentReason: fieldOf(dialog, 'assign-reason')?.value ?? '',
    assignmentNote: fieldOf(dialog, 'assign-note')?.value ?? '',
    operator,
    commandId: commandId ?? createId(),
  })
}
