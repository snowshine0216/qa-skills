// L0.4 Spec sources: for each failing spec + test-repo commit, read the spec at that commit,
// its relative imports (to depth 2), the page objects named in stack frames and the URL-helper
// page object, all under specRoot; save them to evidence/_spec/<sha8>/<path> with sha256.
// I/O through io.git ({ hasCommit, fetchBranch, show }) and io.fs.writeText only.
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { recoverCrashed } from './crashRecovery.mjs'
import { failureInventory } from './inventory.mjs'
import { parseCheckouts, testRepoCommit } from './parse/checkout.mjs'
import { parseEnvLine } from './parse/envLine.mjs'
import { candidatePaths, isUnderRoot, relativeImports } from './resolve/imports.mjs'

// Page objects that define the open/edit/create URL helpers (resolve/openUrl learns their shapes);
// BasePage holds openCustomAppById (SPEC-hand-check F1 shape (a)).
export const URL_HELPER_MODULES = Object.freeze(['pageObjects/library/LibraryPage.js', 'pageObjects/base/BasePage.js'])
export const IMPORT_DEPTH = 2
export const MAX_FILES = 80
export const MAX_FILE_BYTES = 2 * 1024 * 1024

const unique = (items) => items.filter((x, i) => x && items.indexOf(x) === i)
const sha8 = (sha) => sha.slice(0, 8)
const sha256 = (text) => createHash('sha256').update(text).digest('hex')

export const specFile = (commit, path) => `evidence/_spec/${sha8(commit)}/${path}`

/** Pure: what to read for one raw, or null (unreadable console, no failing spec). */
export const specPlan = (raw, specRoot) => {
  const text = raw.consoleText
  if (typeof text !== 'string' || text.trim() === '') return null
  const inventory = failureInventory(text, specRoot)
  const { recovered } = recoverCrashed(text, inventory)
  const specs = unique([...inventory.tcs.map((t) => t.spec.path), ...recovered.map((e) => e.spec)]).filter((p) => isUnderRoot(p, specRoot))
  if (specs.length === 0) return null
  const branch = parseEnvLine(text)?.branch ?? null
  const pick = branch ? testRepoCommit(parseCheckouts(text), branch) : null
  const frames = unique(inventory.details.flatMap((d) => d.frames.map((f) => f.path))).filter((p) => isUnderRoot(p, specRoot))
  return { commit: pick?.sha ?? null, branch, specs, frames }
}

// One reader per run: commit checks, shows and writes are done once each (I/O edge state).
const createReader = (io, runDir) => {
  const commits = new Map()
  const shows = new Map()
  const written = new Set()
  const ensureCommit = (sha, branch) => {
    if (!commits.has(sha)) {
      commits.set(sha, (async () => {
        if (await io.git.hasCommit(sha)) return null
        const fetched = await io.git.fetchBranch(branch)
        if (await io.git.hasCommit(sha)) return null
        const why = fetched.ok ? '' : ` (${fetched.error})`
        return `test repo commit ${sha8(sha)} not in the clone after fetch origin ${branch}${why}`
      })())
    }
    return commits.get(sha)
  }
  const showOne = (sha, path) => {
    const key = `${sha}:${path}`
    if (!shows.has(key)) shows.set(key, io.git.show(sha, path).then((t) => (typeof t === 'string' && Buffer.byteLength(t) <= MAX_FILE_BYTES ? t : null)))
    return shows.get(key)
  }
  const show = async (sha, path) => {
    for (const candidate of candidatePaths(path)) {
      const text = await showOne(sha, candidate)
      if (text !== null) return { path: candidate, text }
    }
    return null
  }
  const save = async (sha, path, text) => {
    const file = specFile(sha, path)
    if (!written.has(file)) {
      written.add(file)
      await io.fs.writeText(join(runDir, file), text)
    }
    return { text, file, sha256: sha256(text) }
  }
  return { ensureCommit, show, save }
}

// Breadth-first: the spec (depth 0), its imports (1), theirs (2); then frame and URL-helper modules (not followed).
const readTree = async (reader, sha, spec, leaves, specRoot) => {
  const found = new Map()
  const visit = async (paths, depth) => {
    const next = []
    for (const path of paths) {
      if (found.has(path) || found.size >= MAX_FILES || !isUnderRoot(path, specRoot)) continue
      const hit = await reader.show(sha, path)
      if (!hit) continue
      found.set(hit.path, hit.text)
      if (depth < IMPORT_DEPTH) next.push(...relativeImports(hit.text, hit.path))
    }
    if (next.length > 0 && depth < IMPORT_DEPTH) await visit(unique(next), depth + 1)
  }
  await visit([spec], 0)
  await visit(leaves, IMPORT_DEPTH)
  return found
}

const sourcesFor = async (reader, plan, specRoot) => {
  if (!plan.commit) return { commit: null, sha8: null, files: {}, missing: {}, error: `no test repo commit in the console (no checkout of branch ${plan.branch ?? 'unknown'})` }
  const base = { commit: plan.commit, sha8: sha8(plan.commit), files: {}, missing: {} }
  const error = await reader.ensureCommit(plan.commit, plan.branch)
  if (error) return { ...base, error }
  const leaves = [...plan.frames, ...URL_HELPER_MODULES.map((m) => `${specRoot}/${m}`)]
  const trees = await Promise.all(plan.specs.map((spec) => readTree(reader, plan.commit, spec, leaves, specRoot)))
  const texts = new Map(trees.flatMap((t) => [...t]))
  const saved = await Promise.all([...texts].map(async ([path, text]) => [path, await reader.save(plan.commit, path, text)]))
  const missing = Object.fromEntries(plan.specs.filter((s) => !texts.has(s)).map((s) => [s, `${s} not at commit ${sha8(plan.commit)}`]))
  return { ...base, files: Object.fromEntries(saved), missing, error: null }
}

/** Raws with `specSources` attached (raws with nothing to read are returned unchanged). */
export const gatherSpecSources = async (raws, profile, io, runDir) => {
  const reader = createReader(io, runDir)
  const specRoot = profile.testRepo.specRoot
  return raws.reduce(async (acc, raw) => {
    const done = await acc
    const plan = specPlan(raw, specRoot)
    return [...done, plan ? { ...raw, specSources: await sourcesFor(reader, plan, specRoot) } : raw]
  }, Promise.resolve([]))
}
