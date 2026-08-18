import {
  assignPayload, isAssignDialogBusy, runAssignWhileBusy,
} from './assign-actions.mjs'
import { applyAssignOutcome, classifyAssignResult, successAnnouncement } from './assign-outcome.mjs'
import { assignControls } from './state.mjs'

export async function submitAssignIssue({
  dialog, issueKey, row, draft, operator, roster, directory,
  assignIssue, setDraft, announce, writeOperator, resolveOperator, load, onBusyCleared,
  rowAfterLoad,
}) {
  if (isAssignDialogBusy(dialog)) return
  const controls = assignControls({ row, operator, draft, roster })
  if (!row || controls.disabled) return
  const body = assignPayload({ dialog, row, directory, commandId: draft.commandId })
  if (!body) return
  setDraft(issueKey, { commandId: body.commandId, error: null })
  let result
  try {
    result = await runAssignWhileBusy(dialog, () => assignIssue(issueKey, body))
  } catch {
    result = { response: null, body: null, parseOk: false, transport: true }
  }
  await onBusyCleared()
  dialog?.close()
  const outcome = classifyAssignResult({ result, issueKey })
  const applied = applyAssignOutcome({
    outcome, body, issueKey, setDraft, announce, writeOperator,
    operators: directory, resolveOperator,
  })
  if (!outcome.reload) return applied
  await load()
  if (applied.announceSuccess) {
    announce(successAnnouncement(rowAfterLoad?.(issueKey), body.selectedAccountId, issueKey))
  }
  return applied
}
