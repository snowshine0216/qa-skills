// Full dashboard-open flow per iteration: POST instance -> GET instance -> POST intake.
// Returns one tagged sample per sub-call. `ok` is per-API: get-instance 500 is the
// EXPECTED cube-error for the target dashboard, so it counts as a real response (ok),
// while timeouts (0) and infra failures (>=502) are not ok.
import { buildIntakeBody } from './intake.mjs'

export const parseInstanceId = (json) => json?.mid ?? json?.instanceId ?? json?.id ?? null

const okFor = (api, status) =>
  api === 'get'
    ? (status >= 200 && status < 300) || status === 500
    : status >= 200 && status < 300

const timedReq = async (api, url, opts, fetchImpl, timeoutMs, parseJson = false) => {
  const start = performance.now()
  try {
    const finalOpts = timeoutMs ? { ...opts, signal: AbortSignal.timeout(timeoutMs) } : opts
    const res = await fetchImpl(url, finalOpts)
    const ms = performance.now() - start
    let json = null
    if (parseJson) {
      try {
        json = await res.json()
      } catch {
        json = null
      }
    }
    return { sample: { api, status: res.status, ok: okFor(api, res.status), ms }, json }
  } catch {
    return { sample: { api, status: 0, ok: false, ms: performance.now() - start }, json: null }
  }
}

const getInstanceQuery = '?includeTOC=true&includeShortcutInfo=true&resultFlag=3&checkPrompted=true'

export const makeFlowRequester = ({
  session,
  baseUrl,
  dossierId,
  projectId,
  applicationId,
  intakeTemplate,
  fetchImpl = fetch,
  timeoutMs,
  now = Date.now,
}) => {
  const authHeaders = {
    'Content-Type': 'application/json',
    'X-MSTR-AuthToken': session.token,
    Cookie: session.cookieHeader,
  }
  let iteration = 0

  return async () => {
    iteration += 1
    const samples = []

    const inst = await timedReq(
      'instance',
      `${baseUrl}/api/dossiers/${dossierId}/instances`,
      {
        method: 'POST',
        headers: { ...authHeaders, 'X-MSTR-ProjectID': projectId, Prefer: 'respond-async' },
        body: JSON.stringify({ persistViewState: true, resolveOnly: false, applicationId, enableParallelRendering: true }),
      },
      fetchImpl,
      timeoutMs,
      true,
    )
    samples.push(inst.sample)
    const mid = parseInstanceId(inst.json)

    let getUrl = null
    if (mid) {
      getUrl = `${baseUrl}/api/dossiers/${dossierId}/instances/${mid}${getInstanceQuery}`
      const got = await timedReq(
        'get',
        getUrl,
        { method: 'GET', headers: { ...authHeaders, 'X-MSTR-ProjectID': projectId } },
        fetchImpl,
        timeoutMs,
      )
      samples.push(got.sample)
    }

    const body = buildIntakeBody(intakeTemplate, { iteration, nowMs: now() })
    if (mid) {
      const relUrl = `/MicroStrategyLibrary/api/dossiers/${dossierId}/instances/${mid}${getInstanceQuery}`
      body.networkErrors = body.networkErrors.map((e) => ({ ...e, url: relUrl }))
    }
    const intake = await timedReq(
      'intake',
      `${baseUrl}/api/autoExpert/intake`,
      { method: 'POST', headers: authHeaders, body: JSON.stringify(body) },
      fetchImpl,
      timeoutMs,
    )
    samples.push(intake.sample)

    return samples
  }
}
