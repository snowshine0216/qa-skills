import { realpathSync as defaultRealpathSync } from 'node:fs'
import { lstat, readdir, readFile as defaultReadFile } from 'node:fs/promises'
import { join } from 'node:path'
import { buildAcquisitionReceipt } from './acquisitionReceipt.mjs'
import { sha256Hex } from './identity.mjs'
import {
  canAfford, clockNow, EXECUTION_FILES, executionBudget, featureRunsPath,
  historyFromFiles, isScenarioMember, memberRelative, resolveContainedLocator,
  runLocator, sourceContractOf, sourceDigest,
} from './executionSources.mjs'

async function listNames(path) {
  try { return await readdir(path) } catch { return [] }
}

async function walkScenarioMembers(runDir, sourceRoot, realpathSync) {
  const rootReal = realpathSync(sourceRoot)
  const units = await listNames(join(runDir, 'scenarios'))
  const files = await units.sort().reduce(async (previous, unit) => {
    const acc = await previous
    const unitDir = join(runDir, 'scenarios', unit)
    const top = ['meta.json', 'result.json'].map((name) => {
      const path = join(unitDir, name)
      return { path, relativePath: memberRelative(rootReal, path) }
    }).filter((row) => isScenarioMember(row.relativePath))
    const ordinals = await listNames(join(unitDir, 'attempts'))
    const attempts = ordinals.sort().map((ordinal) => {
      const path = join(unitDir, 'attempts', ordinal, 'result.json')
      return { path, relativePath: memberRelative(rootReal, path) }
    }).filter((row) => isScenarioMember(row.relativePath))
    return [...acc, ...top, ...attempts]
  }, Promise.resolve([]))
  return files
}

async function runMemberPaths(runDir, sourceRoot, realpathSync) {
  const rootReal = realpathSync(sourceRoot)
  const top = EXECUTION_FILES.map((name) => ({
    path: join(runDir, name),
    relativePath: memberRelative(rootReal, join(runDir, name)),
    name,
  }))
  const scenarios = await walkScenarioMembers(runDir, sourceRoot, realpathSync)
  return [...top, ...scenarios.map((row) => ({ ...row, name: row.relativePath }))]
}

async function readMember({ path, relativePath, readFile, realpathSync, sourceRoot }) {
  const contained = resolveContainedLocator({ sourceRoot, locator: relativePath, realpathSync })
  if (!contained.ok) return { error: contained.reason, relativePath }
  try {
    const bytes = await readFile(path)
    const buffer = Buffer.isBuffer(bytes) ? bytes : Buffer.from(String(bytes))
    return { relativePath, bytes: buffer, sha256: sha256Hex(buffer), byteLength: buffer.length }
  } catch (error) {
    if (error?.code === 'ENOENT') return null
    return { error: error.code ?? error.message, relativePath }
  }
}

async function readMembers(members, acc, context) {
  if (members.length === 0) return acc
  const [member, ...rest] = members
  const afford = canAfford({ budget: context.budget, used: acc.used, startedAt: context.startedAt, now: context.now, files: 1 })
  if (!afford.ok) return { ...acc, skipped: { runFolderId: context.runId, reason: afford.reason } }
  const loaded = await readMember({ ...member, ...context })
  if (loaded == null) return readMembers(rest, acc, context)
  if (loaded.error) return { ...acc, skipped: { runFolderId: context.runId, reason: loaded.error } }
  const affordBytes = canAfford({
    budget: context.budget, used: acc.used, startedAt: context.startedAt, now: context.now, bytes: loaded.byteLength,
  })
  if (!affordBytes.ok) return { ...acc, skipped: { runFolderId: context.runId, reason: affordBytes.reason } }
  return readMembers(rest, {
    files: [...acc.files, loaded],
    used: { ...acc.used, files: acc.used.files + 1, bytes: acc.used.bytes + loaded.byteLength },
  }, context)
}

async function inspectRun(input) {
  const affordRun = canAfford({ budget: input.budget, used: input.used, startedAt: input.startedAt, now: input.now, runs: 1 })
  if (!affordRun.ok) return { skipped: { runFolderId: input.runId, reason: affordRun.reason }, used: input.used, files: [] }
  const members = await runMemberPaths(input.runDir, input.sourceRoot, input.realpathSync)
  const acc = await readMembers(members, {
    files: [], used: { ...input.used, runs: input.used.runs + 1 },
  }, input)
  if (acc.skipped) return { skipped: acc.skipped, used: acc.used, files: acc.files }
  return {
    source: {
      locator: runLocator(input.skill, input.featureKey, input.runId),
      runFolderId: input.runId,
      digest: sha256Hex(sourceDigest(acc.files)),
      contract: sourceContractOf(acc.files.map((file) => file.relativePath)),
    },
    files: acc.files,
    used: acc.used,
  }
}

function executionReceipt(input) {
  const complete = input.skippedRuns.length === 0
  const reason = input.skippedRuns[0]?.reason ?? null
  return buildAcquisitionReceipt({
    sourceKind: 'execution-source',
    sourceLocator: { kind: 'execution-root', skill: input.skill, featureKey: input.featureKey },
    status: complete ? 'captured' : 'truncated',
    reason,
    scope: {
      caseKeys: [], sourceKeys: [input.featureKey], complete,
      missingDimensions: complete ? [] : ['execution-remainder'],
    },
    startedAt: input.started, finishedAt: clockNow(input.now),
    pageCount: 1, itemCount: input.sources.length, serverHasMore: !complete, truncated: !complete,
    limits: input.budget,
    contentDigests: input.allFiles.slice(0, 12).map((file) => ({
      representation: 'execution-source-bytes/v1', contentDigest: file.sha256,
      byteLength: file.byteLength, wireBytesDigest: null,
    })),
    dependentCaseKeys: [], nextAction: complete ? null : { reason },
    requestCount: input.used.files, continuation: complete ? null : { skippedRuns: input.skippedRuns },
    resultingFields: ['executionSources'],
  })
}

async function inspectAll(runIds, acc, context) {
  if (runIds.length === 0) return acc
  const [runId, ...rest] = runIds
  const result = await inspectRun({ ...context, runId, runDir: join(context.runsRoot, runId), used: acc.used })
  return inspectAll(rest, {
    used: result.used,
    inspectedRuns: result.source ? [...acc.inspectedRuns, runId] : acc.inspectedRuns,
    skippedRuns: result.skipped ? [...acc.skippedRuns, result.skipped] : acc.skippedRuns,
    sources: result.source ? [...acc.sources, result.source] : acc.sources,
    allFiles: result.files ? [...acc.allFiles, ...result.files] : acc.allFiles,
  }, context)
}

export async function listExecutionSources({
  sourceRoot, skill = 'qa-browser-test', featureKey, budget: limits, now, startedAt,
  readFile = defaultReadFile, realpathSync = defaultRealpathSync,
} = {}) {
  const budget = executionBudget(limits)
  const started = startedAt ?? clockNow(now)
  const rootReal = realpathSync(sourceRoot)
  const runsRoot = featureRunsPath(rootReal, skill, featureKey)
  const acc = await inspectAll((await listNames(runsRoot)).sort(), {
    used: { runs: 0, files: 0, bytes: 0 }, inspectedRuns: [], skippedRuns: [], sources: [], allFiles: [],
  }, { sourceRoot: rootReal, skill, featureKey, budget, now, startedAt: started, readFile, realpathSync, runsRoot })
  return {
    sources: acc.sources, inspectedRuns: acc.inspectedRuns, skippedRuns: acc.skippedRuns,
    filesRead: acc.used.files, bytesRead: acc.used.bytes,
    receipt: executionReceipt({ ...acc, skill, featureKey, started, now, budget }),
  }
}

export async function readExecutionSource({
  sourceRoot, locator, discoveredDigest, now, readFile = defaultReadFile, realpathSync = defaultRealpathSync,
} = {}) {
  const contained = resolveContainedLocator({ sourceRoot, locator, realpathSync })
  if (!contained.ok) return Promise.reject(Object.assign(new Error(contained.reason), { reason: contained.reason }))
  const rootReal = realpathSync(sourceRoot)
  const stat = await lstat(contained.path).catch(() => null)
  if (stat?.isSymbolicLink()) {
    const escaped = resolveContainedLocator({ sourceRoot: rootReal, locator: realpathSync(contained.path), realpathSync })
    if (!escaped.ok) return Promise.reject(Object.assign(new Error(escaped.reason), { reason: escaped.reason }))
  }
  if (stat && !stat.isDirectory()) {
    return Promise.reject(Object.assign(new Error('outside-root'), { reason: 'outside-root' }))
  }
  const files = (await runMemberPaths(contained.path, rootReal, realpathSync)).reduce(async (previous, member) => {
    const acc = await previous
    const loaded = await readMember({ ...member, readFile, realpathSync, sourceRoot: rootReal })
    if (loaded == null) return acc
    if (loaded.error) throw Object.assign(new Error(loaded.error), { reason: loaded.error })
    return [...acc, loaded]
  }, Promise.resolve([]))
  const loadedFiles = await files
  const digest = sha256Hex(sourceDigest(loadedFiles))
  if (discoveredDigest && digest !== discoveredDigest) {
    return Promise.reject(Object.assign(new Error('source-digest-changed'), { reason: 'source-digest-changed' }))
  }
  const parts = contained.relative.split('/')
  const history = historyFromFiles(loadedFiles, { runFolderId: parts.at(-1), runId: null, runKey: null })
  return {
    history,
    sourceIdentity: {
      sourceRoot, skill: parts[0], featureKey: parts[1], runFolderId: parts.at(-1),
      runId: history.run.run_id ?? null, runKey: history.run.run_key ?? null, retrievedAt: clockNow(now),
    },
    digest, files: history.files,
  }
}
