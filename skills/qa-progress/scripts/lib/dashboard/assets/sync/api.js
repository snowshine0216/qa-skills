(() => {
async function request(path, body) {
  const response = await fetch(path, { cache: 'no-store', ...(body ? {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
  } : {}) })
  const data = await response.json()
  if (!response.ok) throw Object.assign(new Error(data.error ?? 'SYNC_UNAVAILABLE'), { current: data.current })
  return data
}
globalThis.qaSyncApi = {
  catalog: () => request('/api/sync-catalog'),
  list: () => request('/api/sync-attempts'),
  start: body => request('/api/sync-attempts', body),
  retry: body => request('/api/sync-retries', body),
}
})()
