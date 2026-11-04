'use strict'
{
// M4: a queue form saves through the backend; on success the calendar reloads, so the queue counts and KPIs follow.
const forms = globalThis.qaQueueForms
const MESSAGES = {
  STALE_FACTS: 'The PR facts changed since this list was read. Reload the view and confirm the current facts.',
  STALE_REVISION: 'Someone saved this first. Reload the view and try again.',
  INVALID_PR_ANSWER: 'Choose a kind of change and give both TC counts (0 or more).',
  RECORD_NOT_FOUND: 'This PR is no longer in the retained evidence.',
  INVALID_TARGET_VALUE: 'Give a target of 0 or more.',
  REASON_REQUIRED: 'Give a reason for the target.',
}
const refusal = ({ status, result }) => MESSAGES[result?.error] ?? `Not saved: ${result?.error ?? 'error'} (HTTP ${status}).`
const status = (form, text) => { const output = form.querySelector('.queue-form-status'); if (output) output.textContent = text }

const SAVES = {
  'queue-confirm': { save: form => globalThis.qaQueueApi.confirmPr({ ...forms.confirmPayload(form), mutationId: globalThis.crypto.randomUUID() }),
    event: 'qa-pr-confirmation-saved', done: 'Saved the PR confirmation. The view reloads with the new counts.' },
  'queue-target': { save: form => globalThis.qaTargetsApi.save({ ...forms.targetPayload(form), mutationId: globalThis.crypto.randomUUID() }),
    event: 'qa-target-saved', done: 'Saved the target. The view reloads with the new counts.' },
}

async function submitted(event) {
  const form = event.target
  const kind = Object.keys(SAVES).find(name => form.classList?.contains(name))
  if (!kind) return
  event.preventDefault()
  const button = form.querySelector('button[type="submit"]')
  button.disabled = true
  status(form, 'Saving…')
  try {
    const outcome = await SAVES[kind].save(form)
    if (!outcome.ok) { status(form, refusal(outcome)); return }
    document.getElementById('queue-status').textContent = SAVES[kind].done
    document.dispatchEvent(new CustomEvent(SAVES[kind].event, { detail: outcome.result }))
  } catch { status(form, 'Not saved: the local server did not answer. Try again.') }
  finally { button.disabled = false }
}

document.getElementById('confirmation-queue')?.addEventListener('submit', event => { void submitted(event) })
}
