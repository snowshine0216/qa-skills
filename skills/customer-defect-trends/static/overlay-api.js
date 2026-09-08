import { getJson, parseJsonText } from './api.js'

export const loadOverlayQueue = () => getJson('/api/overlay/queue')

export const loadOverlayItem = (key) => getJson(`/api/overlay/item/${encodeURIComponent(key)}`)

const postJson = async (path, payload) => {
  const response = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  const parsed = parseJsonText(await response.text())
  return { response, body: parsed.body, parseOk: parsed.ok }
}

export const postOverlayAccept = (payload) => postJson('/api/overlay/accept', payload)

export const postOverlayReview = (payload) => postJson('/api/overlay/review', payload)
