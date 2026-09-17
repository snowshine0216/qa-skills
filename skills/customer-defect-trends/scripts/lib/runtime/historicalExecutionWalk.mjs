import { realpathSync } from 'node:fs'
import { readdir } from 'node:fs/promises'
import { basename, join } from 'node:path'
import {
  EXECUTION_FILES, historyFromFiles, memberRelative, resolveContainedLocator,
} from '../evidence/executionSources.mjs'
import { sha256Hex } from '../evidence/identity.mjs'
import { addIo } from './executionSearch.mjs'

const emptyIo = () => ({ directoryList: 0, fileRead: 0, providerRequest: 0 })
const SKILL = 'qa-browser-test'

export function resolveExecutionRunsRoot({ sourceRoot, skill = SKILL, featureKey }) {
  const skillRoot = basename(sourceRoot) === skill ? sourceRoot : join(sourceRoot, skill)
  return join(skillRoot, featureKey, 'runs')
}

function chargeFile(requestBudget, contentId) {
  if (!requestBudget?.charge) return { allowed: true, reason: null }
  return requestBudget.charge({ family: 'execution-source', kind: 'file', contentId })
}

function runFolderId(runDir) {
  return String(runDir).split('/').filter(Boolean).at(-1)
}

export function emptyWalk() {
  return {
    runs: [], truncated: false, permissionDenied: false, missing: false,
    enumerated: true, reason: null, io: emptyIo(),
  }
}

export function containedRun(locator, executionRoots) {
  const matched = executionRoots.map((sourceRoot) => ({
    sourceRoot, contained: resolveContainedLocator({ sourceRoot, locator }),
  })).find((row) => row.contained.ok)
  if (!matched) throw Object.assign(new Error('outside-root'), { reason: 'outside-root' })
  return { sourceRoot: matched.sourceRoot, runDir: matched.contained.path }
}

export function locateOriginals(originals, executionRoots) {
  return { ...emptyWalk(), runs: originals.map((locator) => containedRun(locator, executionRoots)) }
}

export function uniqueRuns(runs) {
  const seen = new Set()
  return runs.filter((row) => {
    if (seen.has(row.runDir)) return false
    seen.add(row.runDir)
    return true
  })
}

async function readNamedFile({ path, sourceRoot, requestBudget, readFile, name, files }) {
  const charged = chargeFile(requestBudget, path)
  if (!charged.allowed) {
    return { files, truncated: true, reason: charged.reason, permissionDenied: false, io: emptyIo() }
  }
  try {
    const bytes = await readFile(path)
    const buffer = Buffer.isBuffer(bytes) ? bytes : Buffer.from(String(bytes))
    return {
      files: [...files, {
        relativePath: memberRelative(sourceRoot, path), bytes: buffer,
        sha256: sha256Hex(buffer), byteLength: buffer.length, name,
      }],
      truncated: false, reason: null, permissionDenied: false,
      io: { ...emptyIo(), fileRead: 1 },
    }
  } catch (error) {
    if (error?.code === 'ENOENT') {
      return { files, truncated: false, reason: null, permissionDenied: false, io: { ...emptyIo(), fileRead: 1 } }
    }
    if (error?.code === 'EACCES' || error?.code === 'EPERM') {
      return {
        files, truncated: false, reason: error.code, permissionDenied: true,
        io: { ...emptyIo(), fileRead: 1 },
      }
    }
    throw error
  }
}

async function readContractFiles(input) {
  const { names, files, io = emptyIo(), truncated = false, reason = null, permissionDenied = false } = input
  if (names.length === 0 || truncated || permissionDenied) {
    return { files, truncated, reason, permissionDenied, io }
  }
  const [name, ...rest] = names
  const loaded = await readNamedFile({ ...input, name, path: join(input.runDir, name) })
  return readContractFiles({
    ...input, names: rest, files: loaded.files, io: addIo(io, loaded.io),
    truncated: loaded.truncated, reason: reason ?? loaded.reason, permissionDenied: loaded.permissionDenied,
  })
}

async function readContractHistory(input) {
  const sourceRoot = realpathSync(input.sourceRoot)
  const loaded = await readContractFiles({ ...input, sourceRoot, names: EXECUTION_FILES, files: [] })
  return {
    history: historyFromFiles(loaded.files, {
      runFolderId: runFolderId(input.runDir), runId: null, runKey: null,
    }),
    files: loaded.files, truncated: loaded.truncated, reason: loaded.reason,
    permissionDenied: loaded.permissionDenied, io: loaded.io,
  }
}

async function listRunDirectories({ runsRoot, requestBudget }) {
  const charged = chargeFile(requestBudget, runsRoot)
  if (!charged.allowed) {
    return {
      paths: [], truncated: true, reason: charged.reason, missing: false,
      listed: false, permissionDenied: false, io: emptyIo(),
    }
  }
  try {
    const names = (await readdir(runsRoot)).sort()
    return {
      paths: names.map((name) => join(runsRoot, name)), truncated: false, reason: null,
      missing: false, listed: true, permissionDenied: false, io: { ...emptyIo(), directoryList: 1 },
    }
  } catch (error) {
    if (error?.code === 'ENOENT') {
      return {
        paths: [], truncated: false, reason: 'execution-root-not-found', missing: true,
        listed: false, permissionDenied: false, io: { ...emptyIo(), directoryList: 1 },
      }
    }
    if (error?.code === 'EACCES' || error?.code === 'EPERM') {
      return {
        paths: [], truncated: false, reason: error.code, missing: false,
        listed: false, permissionDenied: true, io: { ...emptyIo(), directoryList: 1 },
      }
    }
    throw error
  }
}

export async function walkFeatureRuns({ executionRoots, featureKey, skill, requestBudget, acc }) {
  if (executionRoots.length === 0) return acc
  const [sourceRoot, ...rest] = executionRoots
  const listedRuns = await listRunDirectories({
    runsRoot: resolveExecutionRunsRoot({ sourceRoot, skill, featureKey }), requestBudget,
  })
  const stopped = listedRuns.truncated || listedRuns.permissionDenied
  const next = {
    truncated: acc.truncated || listedRuns.truncated,
    permissionDenied: acc.permissionDenied || listedRuns.permissionDenied,
    missing: acc.missing || listedRuns.missing,
    enumerated: acc.enumerated && listedRuns.listed && !stopped,
    reason: acc.reason ?? listedRuns.reason,
    io: addIo(acc.io, listedRuns.io),
    runs: stopped ? acc.runs : [...acc.runs, ...listedRuns.paths.map((runDir) => ({ sourceRoot, runDir }))],
  }
  if (stopped) return next
  return walkFeatureRuns({ executionRoots: rest, featureKey, skill, requestBudget, acc: next })
}

export async function readRuns(runs, acc, context) {
  if (runs.length === 0) return { ...acc, skipped: acc.skipped ?? [] }
  if (acc.used >= context.maxRuns) {
    return { ...acc, truncated: true, reason: acc.reason ?? 'max-runs', skipped: [...(acc.skipped ?? []), ...runs] }
  }
  const [head, ...rest] = runs
  const loaded = await readContractHistory({ ...head, ...context })
  const next = {
    histories: [...acc.histories, loaded.history],
    files: [...(acc.files ?? []), ...loaded.files],
    inspected: [...(acc.inspected ?? []), head],
    used: acc.used + 1,
    truncated: acc.truncated || loaded.truncated,
    permissionDenied: acc.permissionDenied || loaded.permissionDenied,
    reason: acc.reason ?? loaded.reason,
    io: addIo(acc.io, loaded.io),
    skipped: acc.skipped ?? [],
  }
  if (next.truncated || next.permissionDenied) return { ...next, skipped: [...next.skipped, ...rest] }
  return readRuns(rest, next, context)
}
