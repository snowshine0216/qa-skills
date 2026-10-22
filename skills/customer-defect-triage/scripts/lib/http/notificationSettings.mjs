import { nextReminderAt } from '../notification/reminder/schedule.mjs'
import { hasJsonContentType, isSameOrigin, readJsonBody } from './security.mjs'

const SETTINGS_PATH = '/api/notification-settings'
const validUpdate = (body) => body && typeof body === 'object' && !Array.isArray(body)
  && Object.keys(body).every((key) => ['expectedRevision', 'noProgressEnabled', 'humanReviewEnabled'].includes(key))
  && ['noProgressEnabled', 'humanReviewEnabled'].some((key) => Object.hasOwn(body, key))
  && Number.isSafeInteger(body.expectedRevision) && body.expectedRevision >= 0
  && ['noProgressEnabled', 'humanReviewEnabled'].filter((key) => Object.hasOwn(body, key))
    .every((key) => typeof body[key] === 'boolean')

const bodyOf = (settings, now = new Date().toISOString()) => ({
  ...settings, nextReminderAt: nextReminderAt(now), cadenceDays: 14,
})

const parseBody = async (request) => {
  if (!hasJsonContentType(request.headers['content-type'])) return { status: 415, error: 'invalid_content_type' }
  if (!isSameOrigin(request.headers.origin, request.headers.host)) return { status: 403, error: 'invalid_origin' }
  try { return { body: await readJsonBody(request) } }
  catch (error) { return { status: error.status ?? 400, error: error.error ?? 'invalid_json' } }
}

const notAvailable = () => ({ status: 503, body: { error: 'notification_settings_unavailable' } })

export const dispatchNotificationSettings = async (store, request, url, now) => {
  if (url.pathname !== SETTINGS_PATH) return null
  if (!store) return notAvailable()
  try {
    if (request.method === 'GET') return { status: 200, body: bodyOf(await store.read(), now) }
    if (request.method !== 'PUT') return null
    const parsed = await parseBody(request)
    if (parsed.error) return { status: parsed.status, body: { error: parsed.error } }
    if (!validUpdate(parsed.body)) return { status: 400, body: { error: 'invalid_notification_settings' } }
    const saved = await store.update(parsed.body)
    if (saved.conflict) return { status: 409, body: { error: 'stale_revision', current: bodyOf(saved.current, now) } }
    return { status: 200, body: bodyOf(saved, now) }
  } catch {
    return notAvailable()
  }
}
