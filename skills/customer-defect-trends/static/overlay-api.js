import { getJson, parseJsonText } from './api.js'

export const loadOverlayQueue = () => getJson('/api/overlay/queue')

export const loadOverlayItem = (key) => getJson(`/api/overlay/item/${encodeURIComponent(key)}`)

export async function postOverlayAccept(payload) {
  const response = await fetch('/api/overlay/accept', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  const parsed = parseJsonText(await response.text())
  return { response, body: parsed.body, parseOk: parsed.ok }
}
