import { assignmentReasonCopy, canSubmitAssign, OVERRIDE_REASONS } from './state.mjs'
import { escape, optionHtml } from './render-shell.mjs'

const actorOptions = (operators, roster) => (operators?.length ? operators : roster ?? [])

export const assignmentReasonHtml = (command) => {
  const copy = assignmentReasonCopy(command)
  if (!copy) return ''
  return `<p class="assignment-reason" data-field="assignment-reason">${escape(copy)}</p>`
}

export const assignDialogHtml = ({
  operators = [],
  roster = [],
  actorId = '',
  selectedAccountId = '',
  assignmentReason = '',
  assignmentNote = '',
} = {}) => {
  const actors = actorOptions(operators, roster)
  const canSubmit = canSubmitAssign({ actorId, selectedAccountId, assignmentReason, assignmentNote })
  return `<dialog id="assign-dialog" class="status-modal" aria-busy="false">
    <h2>Assign</h2>
    <form data-assign-form onsubmit="event.preventDefault()">
      <label>Acting as
        <select name="acting-as" data-field="assign-actor" aria-label="Acting as" required>
          <option value="">Select operator</option>
          ${actors.map((item) => optionHtml(item.accountId, item.displayName, item.accountId === actorId)).join('')}
        </select>
      </label>
      <label>Assign to
        <select name="assign-to" data-field="assign-target" aria-label="Assign to" required>
          <option value="">Select QE</option>
          ${(roster ?? []).map((item) => optionHtml(item.accountId, item.displayName, item.accountId === selectedAccountId)).join('')}
        </select>
      </label>
      <label>Reason
        <select name="assignment-reason" data-field="assign-reason" aria-label="Reason" required>
          <option value="">Select reason</option>
          ${OVERRIDE_REASONS.map(([value, label]) => optionHtml(value, label, value === assignmentReason)).join('')}
        </select>
      </label>
      <label>Note
        <textarea name="assignment-note" data-field="assign-note" aria-label="Note" required>${escape(assignmentNote)}</textarea>
      </label>
      <div class="dialog-actions">
        <button type="submit" data-action="submit-assign"${canSubmit ? '' : ' disabled'}>Assign & comment</button>
        <button type="button" data-action="close-assign">Cancel</button>
      </div>
    </form>
  </dialog>`
}
