// Build and send Auto Expert intake requests.
// buildIntakeBody is pure; postIntake is the I/O boundary (injectable fetch).

// Clone the captured template and vary the fields that must differ per iteration so
// the case service cannot trivially dedupe identical cases.
export const buildIntakeBody = (template, { iteration, nowMs }) => {
  const clone = structuredClone(template)
  clone.networkErrors = clone.networkErrors.map((e) => ({ ...e, timestamp: nowMs }))
  clone.metadata = {
    ...clone.metadata,
    userAgent: `loadtest#${iteration} (${clone.metadata.userAgent})`,
  }
  return clone
}

export const INTAKE_PATH = '/api/autoExpert/intake'

// Send one intake request. Returns a metrics sample { status, ok, ms }.
// A thrown network error is mapped to { status: 0, ok: false } so the driver
// records it instead of crashing the run.
export const postIntake = async (session, baseUrl, body, fetchImpl = fetch, timeoutMs) => {
  const start = performance.now()
  try {
    const opts = {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-MSTR-AuthToken': session.token,
        Cookie: session.cookieHeader,
      },
      body: JSON.stringify(body),
    }
    if (timeoutMs) opts.signal = AbortSignal.timeout(timeoutMs)
    const res = await fetchImpl(`${baseUrl}${INTAKE_PATH}`, opts)
    const ms = performance.now() - start
    return { status: res.status, ok: res.status >= 200 && res.status < 300, ms }
  } catch {
    return { status: 0, ok: false, ms: performance.now() - start }
  }
}

// Build a zero-arg makeRequest closure for the pool driver. Holds the shared
// session and an iteration counter; on a 401 it re-auths once (if `reauth` is
// given) and retries with the fresh session. Local mutation lives at this IO edge.
export const makeIntakeRequester = ({
  session,
  baseUrl,
  template,
  reauth,
  fetchImpl = fetch,
  now = Date.now,
  timeoutMs,
}) => {
  let current = session
  let iteration = 0
  return async () => {
    iteration += 1
    const body = buildIntakeBody(template, { iteration, nowMs: now() })
    let sample = await postIntake(current, baseUrl, body, fetchImpl, timeoutMs)
    if (sample.status === 401 && reauth) {
      current = await reauth()
      sample = await postIntake(current, baseUrl, body, fetchImpl, timeoutMs)
    }
    return sample
  }
}
