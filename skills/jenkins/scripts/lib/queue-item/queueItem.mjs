const API_JSON = '/api/json'

// Pure: GET path for a queue item URL from Location.
export function queueItemApiUrl(queueUrl) {
  const value = String(queueUrl ?? '')
  if (/\/api\/json\/?$/.test(value)) return value.replace(/\/+$/, '')
  return `${value.replace(/\/+$/, '')}${API_JSON}`
}

// Pure: executable is present only when it has a build number.
export function parseExecutable(body) {
  const number = body?.executable?.number
  if (number == null) return null
  return { number, url: body.executable.url ?? null }
}

// Pure: poll interval and optional test-only attempt cap.
export function pollConfig(env = {}) {
  const parsedInterval = Number.parseInt(env.JENKINS_POLL_MS ?? '2000', 10)
  const parsedMax = Number.parseInt(env.JENKINS_POLL_MAX ?? '0', 10)
  return {
    intervalMs: Number.isFinite(parsedInterval) && parsedInterval > 0 ? parsedInterval : 2000,
    maxAttempts: Number.isFinite(parsedMax) && parsedMax > 0 ? parsedMax : 0,
  }
}

function httpErrorPayload(body) {
  if (typeof body === 'string') return body
  try {
    return JSON.stringify(body)
  } catch {
    return String(body)
  }
}

// Poll with injected getJson/sleep. Production maxAttempts is 0 (unlimited).
export async function pollQueueItem({
  getJson,
  sleep,
  queueUrl,
  intervalMs,
  maxAttempts = 0,
}) {
  const apiUrl = queueItemApiUrl(queueUrl)
  let attempts = 0
  for (;;) {
    attempts += 1
    const { status, body } = await getJson(apiUrl)
    if (status === 404) {
      return { ok: false, url: queueUrl, gone: true, executable: null }
    }
    if (status < 200 || status >= 300) {
      const err = new Error(`Jenkins request failed ${status}: ${apiUrl}`)
      err.status = status
      err.url = apiUrl
      err.body = httpErrorPayload(body)
      throw err
    }
    const executable = parseExecutable(body)
    if (executable) {
      return { ok: true, url: queueUrl, gone: false, executable }
    }
    if (maxAttempts > 0 && attempts >= maxAttempts) {
      throw new Error(`queue item still queued after ${attempts} polls: ${queueUrl}`)
    }
    await sleep(intervalMs)
  }
}
