// Judgment I/O edge: read what the pure plan needs (rules.json, history.json, the saved
// spec sources, which image files exist, the judge agent file), then write the frozen
// inputs `judgment/in/<clusterSlug>.json` and `judgment/manifest.json`. Nothing here
// dispatches an agent: the caller prints SPAWN_MANIFEST and stops.
import { access, readFile } from 'node:fs/promises'
import { dirname, isAbsolute, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { derivativePath } from '../media/derivatives.mjs'
import { writeTextAtomic } from '../runstate/runFolder.mjs'
import { IMAGE_KINDS } from './cluster.mjs'
import { MANIFEST_FILE } from './manifest.mjs'
import { judgmentReport, planJudgment } from './plan.mjs'

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..', '..')
export const JUDGE_AGENT_PATH = join(REPO_ROOT, '.github', 'agents', 'automation-review-judge.agent.md')

const isSafeRel = (p) => typeof p === 'string' && p !== '' && !isAbsolute(p) && !p.split('/').includes('..')
const isSpecSource = (p) => isSafeRel(p) && p.startsWith('evidence/_spec/')

const readTextOrNull = (path) => readFile(path, 'utf8').catch((error) => (error.code === 'ENOENT' ? null : Promise.reject(error)))
const exists = (path) => access(path).then(() => true, () => false)

const specFiles = (cases) => [...new Set(cases.flatMap((k) => [k.specRefs?.itBlock?.file, ...(k.specRefs?.helpers ?? []).map((h) => h.file)]))]
  .filter(isSpecSource).sort()

/** Saved spec-source file (run-relative, under evidence/_spec/) → text, for judgeContext. */
export const readJudgeSources = async (runDir, cases) => {
  const pairs = await Promise.all(specFiles(cases).map(async (file) => [file, await readTextOrNull(join(runDir, file))]))
  return Object.fromEntries(pairs.filter(([, text]) => text !== null))
}

/** Run-relative image paths (originals and their `.view.jpg` copies) that exist. */
export const existingImages = async (runDir, cases) => {
  const candidates = [...new Set(cases.flatMap((k) => (k.evidence ?? []).filter((e) => IMAGE_KINDS.includes(e.kind)))
    .flatMap((e) => [e.path, derivativePath(e.path, 'view')]))].filter(isSafeRel)
  const found = await Promise.all(candidates.map(async (p) => ((await exists(join(runDir, p))) ? p : null)))
  return new Set(found.filter(Boolean))
}

const readJson = async (path) => {
  const text = await readTextOrNull(path)
  if (text === null) throw new Error(`judgment: ${path} is missing`)
  return JSON.parse(text)
}

// run.json gather.spectre (the shots and why some have no images); none when unreadable.
const spectreShots = async (runDir) => {
  const text = await readFile(join(runDir, 'run.json'), 'utf8').catch(() => null)
  try {
    const shots = JSON.parse(text)?.gather?.spectre
    return Array.isArray(shots) ? shots : []
  } catch {
    return []
  }
}

const writeAll = async (runDir, plan) => {
  const texts = plan.inputs.map((i) => ({ path: i.path, text: `${JSON.stringify(i.input, null, 2)}\n` }))
  await Promise.all(texts.map((t) => writeTextAtomic(join(runDir, t.path), t.text)))
  const manifestPath = join(runDir, MANIFEST_FILE)
  await writeTextAtomic(manifestPath, `${JSON.stringify(plan.manifest, null, 2)}\n`)
  return { manifestPath, inputBytes: texts.map((t) => Buffer.byteLength(t.text, 'utf8')) }
}

/**
 * @param {{ runDir: string (absolute), runId, cases, contextOf, agentPath?, limits? }} args
 *   cases = the pending cases (full form, from the decide phase); contextOf = adapter judgeContext
 * @returns {Promise<{ manifestPath, manifest, report }>}
 */
export const prepareJudgment = async ({ runDir, runId, cases, contextOf, agentPath = JUDGE_AGENT_PATH, limits }) => {
  const [rules, history, sources, existing, agentText] = await Promise.all([
    readJson(join(runDir, 'rules.json')), readJson(join(runDir, 'history.json')),
    readJudgeSources(runDir, cases), existingImages(runDir, cases), readFile(agentPath, 'utf8'),
  ])
  const shots = await spectreShots(runDir)
  const plan = planJudgment({ runId, runDir, cases, rules, history, sources, existing, agentText, contextOf, shots, ...(limits ? { limits } : {}) })
  const written = await writeAll(runDir, plan)
  return { manifestPath: written.manifestPath, manifest: plan.manifest, report: judgmentReport(plan, written) }
}
