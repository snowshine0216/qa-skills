{
async function body(response) {
  try { return await response.json() } catch { return {} }
}

// Latest applicable target for the metric/date, or null when unset or before the first target.
async function applicable(metricId, effectiveDate) {
  const response = await fetch(`/api/targets/${encodeURIComponent(metricId)}/${encodeURIComponent(effectiveDate)}`)
  if (response.status === 404) return null
  if (!response.ok) throw new Error('TARGET_UNAVAILABLE')
  return body(response)
}

async function save(payload) {
  const response = await fetch('/api/targets', { method: 'POST',
    headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload) })
  return { ok: response.ok, status: response.status, result: await body(response) }
}

globalThis.qaTargetsApi = { applicable, save }
}
