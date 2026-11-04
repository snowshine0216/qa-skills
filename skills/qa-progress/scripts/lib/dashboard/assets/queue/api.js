'use strict'
{
// M4: the queue's one new write, a dashboard owner answer for a merged PR. Targets use qaTargetsApi.save.
async function confirmPr(payload) {
  const response = await fetch('/api/pr-confirmations', { method: 'POST',
    headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload) })
  const result = await response.json().catch(() => ({}))
  return { ok: response.ok, status: response.status, result }
}
globalThis.qaQueueApi = { confirmPr }
}
