// Judge output I/O edge (resume): read each request's frozen input and output and validate
// them (pure validate.mjs); write the repair round (keep each previous output under
// judgment/repair/, write judgment/repair/manifest.json); write the materialized stub
// outputs (TEST_SPAWN_OUTPUT_MODE=materialize only). Nothing here dispatches an agent.
import { access, mkdir, readFile, rename } from 'node:fs/promises'
import { dirname, isAbsolute, join } from 'node:path'
import { writeTextAtomic } from '../runstate/runFolder.mjs'
import { stubOutput } from './materialize.mjs'
import { REPAIR_MANIFEST_FILE, buildRepairManifest, previousPath } from './repair.mjs'
import { parseOutput, validateOutput } from './validate.mjs'

const isJudgmentRel = (p) => typeof p === 'string' && p.startsWith('judgment/') && !isAbsolute(p) && !p.split('/').includes('..')
const readTextOrNull = (path) => readFile(path, 'utf8').catch((error) => (error.code === 'ENOENT' ? null : Promise.reject(error)))
const exists = (path) => access(path).then(() => true, () => false)
const jsonText = (value) => `${JSON.stringify(value, null, 2)}\n`

const missing = (request) => ({ ok: false, errors: [`output: missing (${request.output})`], cases: {} })

const GUID_IN_TEXT = /\b[0-9A-F]{32}\b/gi
const isRunRel = (p) => typeof p === 'string' && !isAbsolute(p) && !p.split('/').includes('..')
const consolePaths = (input) => [...new Set((input?.cases ?? [])
  .flatMap((k) => k.evidence ?? []).filter((e) => e?.kind === 'console-excerpt' && isRunRel(e.path)).map((e) => e.path))]

/** GUIDs in the console evidence files the input references (inside the run folder only), upper-cased. */
export const evidenceGuidsOf = async (runDir, input) => {
  const texts = await Promise.all(consolePaths(input).map((p) => readTextOrNull(join(runDir, p)).catch(() => null)))
  return new Set(texts.filter(Boolean).flatMap((t) => t.match(GUID_IN_TEXT) ?? []).map((g) => g.toUpperCase()))
}

const checkOne = async (runDir, request) => {
  if (!isJudgmentRel(request?.input) || !isJudgmentRel(request?.output)) return { error: `request ${request?.cluster}: input/output must be paths under judgment/` }
  const inputText = await readTextOrNull(join(runDir, request.input))
  const input = inputText === null ? null : parseOutput(inputText)
  if (!input?.ok) return { error: `request ${request.cluster}: frozen input ${request.input} is missing or not JSON` }
  const text = await readTextOrNull(join(runDir, request.output))
  if (text === null) return { request, input: input.value, output: null, present: false, validation: missing(request) }
  const parsed = parseOutput(text)
  if (!parsed.ok) return { request, input: input.value, output: null, present: true, validation: { ok: false, errors: parsed.errors, cases: {} } }
  const evidenceGuids = await evidenceGuidsOf(runDir, input.value)
  return { request, input: input.value, output: parsed.value, present: true, validation: validateOutput(parsed.value, input.value, { evidenceGuids }) }
}

/**
 * @returns {Promise<{ checked: { request, input, output, present, validation }[] } | { errors: string[] }>}
 *   errors = the run's own files are broken (a frozen input missing): reported, never redone
 */
export const checkRequests = async (runDir, requests) => {
  const all = await Promise.all(requests.map((r) => checkOne(runDir, r)))
  const errors = all.filter((c) => c.error).map((c) => c.error)
  return errors.length > 0 ? { errors } : { checked: all }
}

// The output file is moved aside so the repair agent writes a fresh one; a previous copy left
// by an interrupted earlier attempt is reused.
const keepPrevious = async (runDir, c) => {
  const previous = previousPath(c.request)
  if (c.present) {
    await mkdir(dirname(join(runDir, previous)), { recursive: true })
    await rename(join(runDir, c.request.output), join(runDir, previous))
    return previous
  }
  return (await exists(join(runDir, previous))) ? previous : null
}

/** Write the repair round for the failing checked requests. @returns {{ manifestPath, manifest }} */
export const writeRepairRound = async ({ runDir, runId, failing }) => {
  const failures = await Promise.all(failing.map(async (c) => ({ request: c.request, errors: c.validation.errors, previous: await keepPrevious(runDir, c) })))
  const manifest = buildRepairManifest({ runId, runDir, failures })
  const manifestPath = join(runDir, REPAIR_MANIFEST_FILE)
  await writeTextAtomic(manifestPath, jsonText(manifest))
  return { manifestPath, manifest }
}

/** TEST SEAM: a stub output for every request of the judge manifest (materialize.mjs). */
export const writeMaterializedOutputs = async (runDir, manifest) => {
  const written = await Promise.all(manifest.requests.filter((r) => isJudgmentRel(r.input) && isJudgmentRel(r.output)).map(async (r) => {
    const input = JSON.parse(await readFile(join(runDir, r.input), 'utf8'))
    await writeTextAtomic(join(runDir, r.output), jsonText(stubOutput(input)))
    return r.output
  }))
  return written.length
}
