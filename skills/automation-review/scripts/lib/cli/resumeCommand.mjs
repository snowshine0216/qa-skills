// `resume --run <dir>` — T11 STUB. It validates the run folder and its state and, for a run
// awaiting judgment, reports which judge outputs (judgment/out/*.json) are present or
// missing. It reads only: no validation of the outputs, no repair round, no guardrails,
// no synthesis, no render, no state change (all T12/T13). Exit 0 report, 1 usage/state.
import { access, readFile } from 'node:fs/promises'
import { isAbsolute, join, resolve } from 'node:path'
import { MANIFEST_FILE } from '../judgment/manifest.mjs'
import { parseResumeArgs, RESUME_USAGE } from './args.mjs'

const LIMITS = 'resume is a T11 stub: it only lists which judge outputs exist; nothing was validated, decided or rendered '
  + 'and the run stays at awaiting-judgment. Validation, the repair round, guardrails, synthesis and render arrive in T12/T13.'

const readJsonOrNull = async (path) => {
  try { return JSON.parse(await readFile(path, 'utf8')) } catch { return null }
}
const exists = (path) => access(path).then(() => true, () => false)
const isSafeRel = (p) => typeof p === 'string' && p !== '' && !isAbsolute(p) && !p.split('/').includes('..')

const outputStatus = async (runDir, requests) => {
  const checked = await Promise.all(requests.map(async (r) => ({ cluster: r.cluster, ok: isSafeRel(r.output) && (await exists(join(runDir, r.output))) })))
  return { present: checked.filter((c) => c.ok).map((c) => c.cluster), missing: checked.filter((c) => !c.ok).map((c) => c.cluster) }
}

export const resumeCommand = async (argv) => {
  const parsed = parseResumeArgs(argv)
  if (!parsed.ok) return { exitCode: 1, error: 'USAGE', errors: parsed.errors, usage: RESUME_USAGE }
  const runDir = resolve(parsed.args.run)
  const run = await readJsonOrNull(join(runDir, 'run.json'))
  if (run?.apiVersion !== 'automation-review/v1') return { exitCode: 1, error: 'NOT_A_RUN', message: `no readable automation-review run.json in ${runDir}`, runDir }
  const where = { command: 'resume', runDir, runId: run.runId, state: run.state }
  if (run.state !== 'awaiting-judgment') return { exitCode: 1, error: 'NOT_AWAITING_JUDGMENT', message: `run is at ${run.state}, not awaiting-judgment`, ...where }
  const manifest = await readJsonOrNull(join(runDir, MANIFEST_FILE))
  if (!Array.isArray(manifest?.requests)) return { exitCode: 1, error: 'NO_MANIFEST', message: `${MANIFEST_FILE} missing or unreadable`, ...where }
  const status = await outputStatus(runDir, manifest.requests)
  return { exitCode: 0, ...where, stub: true, requests: manifest.requests.length, ...status, limits: LIMITS }
}
