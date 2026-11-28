// Reads what the metrics need from a run folder and the data root. I/O edge; read-only, never throws (a
// missing or broken file is an absent fact). Never reads a secret file (hand/secrets) or a console.
import { readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { CASE_FIELD_PATHS, isResolved } from '../../../../../lib/qa-review/index.mjs'
import { readApprovals } from '../handoff/io.mjs'
import { readOutcomes } from '../outcomes/events.mjs'
import { readCases, readJsonOrNull } from '../runstate/runFiles.mjs'
import { listNames } from '../runstate/runFolder.mjs'

const SKILL_MD = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'SKILL.md')

/** The `version:` of SKILL.md's frontmatter, or 'unknown'. */
export const harnessVersion = async () => {
  const text = await readFile(SKILL_MD, 'utf8').catch(() => '')
  return /^---\n([\s\S]*?)\n---/.exec(text)?.[1].match(/^version:\s*(\S+)/m)?.[1] ?? 'unknown'
}

const at = (obj, path) => path.split('.').reduce((v, key) => v?.[key], obj)

/** true when every case field resolved, false otherwise. */
export const fieldsComplete = (kase) => CASE_FIELD_PATHS.every((path) => isResolved(at(kase, path)))

const stampsIn = async (dir, extra = {}) => {
  const names = (await listNames(join(dir, 'receipts'))).filter((n) => n.endsWith('.json'))
  const stamps = await Promise.all(names.map((n) => readJsonOrNull(join(dir, 'receipts', n))))
  return stamps.filter((s) => s && typeof s.sessionId === 'string').map((s) => ({ ...s, stampDir: dir, ...extra }))
}

const fixSlugs = async (runDir) => (await listNames(join(runDir, 'handoff', 'fix'))).filter((n) => !n.includes('.'))

/** One fix folder: { slug, caseId, session, result, stamps }; null when it holds no fix-session.json. */
const fixFacts = async (runDir, slug) => {
  const dir = join(runDir, 'handoff', 'fix', slug)
  const session = await readJsonOrNull(join(dir, 'fix-session.json'))
  if (!session?.caseId) return null
  const result = await readJsonOrNull(join(runDir, 'handoff', 'fix', `${slug}.result.json`))
  return { slug, caseId: session.caseId, session, result, stamps: await stampsIn(dir, { fixCaseId: session.caseId }), manifest: await readJsonOrNull(join(dir, 'manifest.json')) }
}

const manifestsIn = async (dir, pattern) => {
  const names = (await listNames(dir)).filter((n) => pattern.test(n)).sort()
  return (await Promise.all(names.map((n) => readJsonOrNull(join(dir, n))))).filter(Boolean)
}

// output (run-relative) → the caseIds its judge result names, for every request of the judge manifests.
const judgeOutputs = async (runDir, manifests) => {
  const outputs = manifests.flatMap((m) => (m.requests ?? []).map((r) => r.output)).filter(Boolean)
  const read = await Promise.all(outputs.map(async (o) => [o, ((await readJsonOrNull(join(runDir, o)))?.results ?? []).map((x) => x.caseId).filter(Boolean)]))
  return Object.fromEntries(read)
}

/** @returns {Promise<object>} the run's facts (run, cases, manifests, stamps, fixes, outcomes, approvals, version) */
export const readRunFacts = async ({ runDir, dataRoot }) => {
  const run = await readJsonOrNull(join(runDir, 'run.json'))
  if (!run) return null
  const outcomes = await readOutcomes(dataRoot).catch(() => ({ ok: false }))
  const approvals = await readApprovals(dataRoot).catch(() => ({ ok: false }))
  const slugs = await fixSlugs(runDir)
  const judgeManifests = [await readJsonOrNull(join(runDir, 'judgment', 'manifest.json')), await readJsonOrNull(join(runDir, 'judgment', 'repair', 'manifest.json'))].filter(Boolean)
  return {
    runDir, run, cases: await readCases(runDir).catch(() => []), version: await harnessVersion(), fieldsComplete,
    judgeManifests, outputs: await judgeOutputs(runDir, judgeManifests),
    handManifests: await manifestsIn(join(runDir, 'hand'), /^manifest.*\.json$/),
    runStamps: await stampsIn(runDir),
    fixes: (await Promise.all(slugs.map((s) => fixFacts(runDir, s)))).filter(Boolean),
    outcomes: outcomes.ok ? outcomes.outcomes : [], approvals: approvals.ok ? approvals.approvals : [],
  }
}
