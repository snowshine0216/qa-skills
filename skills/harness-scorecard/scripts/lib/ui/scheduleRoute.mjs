// GET / POST /api/schedule (SPEC-scheduler "Owner change 2026-11-19"): the automation-review schedule
// per profile, and a change to one. Both go through the automation-review CLI (schedule: { run,
// listProfiles }, scheduleCli.mjs); the scorecard keeps no settings logic of its own. A change takes
// the same guard as Refresh and answers (READ_ONLY to anyone but this machine at a loopback Host).
import { readJson, send } from './http.mjs'
import { checkScheduleBody, cliErrorStatus, scheduleRow, setArgv, statusArgv } from './scheduleApi.mjs'

const rowOf = async (run, profile) => {
  const out = await run(statusArgv(profile))
  return out.ok ? scheduleRow(out.body, profile) : { profile, error: out.error }
}

const list = async (res, { run, listProfiles }) => {
  const profiles = listProfiles()
  return send(res, 200, await Promise.all(profiles.map((p) => rowOf(run, p))))
}

const change = async (req, res, { run, listProfiles }) => {
  const body = await readJson(req)
  if (body === null) return send(res, 400, { error: 'INVALID_JSON' })
  const checked = checkScheduleBody(body, listProfiles())
  if (!checked.ok) return send(res, checked.status, { error: checked.error, ...(checked.errors ? { errors: checked.errors } : {}) })
  const out = await run(setArgv(checked.profile, checked.settings))
  if (!out.ok) return send(res, 502, { error: out.error })
  if (out.body.exitCode !== 0) return send(res, cliErrorStatus(out.body), { error: out.body.error, ...(out.body.errors ? { errors: out.body.errors } : {}) })
  return send(res, 200, { status: await rowOf(run, checked.profile), line: out.body.line, reloaded: out.body.reloaded })
}

// refusal: (req) → null | { status, error } (access.mjs writeRefusal for this server's port).
export const handleSchedule = async (req, res, { schedule, refusal }) => {
  if (req.method === 'GET') return list(res, schedule)
  if (req.method !== 'POST') return send(res, 405, { error: 'METHOD_NOT_ALLOWED' })
  const refused = refusal(req)
  if (refused) return send(res, refused.status, { error: refused.error })
  return change(req, res, schedule)
}
