import { realpathSync as defaultRealpathSync } from 'node:fs'
import { isAbsolute, join, relative, resolve } from 'node:path'
import { isoNow } from './identity.mjs'

export const EXECUTION_FILES = Object.freeze([
  'run.json',
  'coverage_execution_manifest.json',
  'coverage_v3_unit_journal.json',
  'coverage_report.json',
])

export function executionBudget(limits = {}) {
  const required = ['maxRuns', 'maxFiles', 'maxBytes', 'elapsedMs']
  const budget = Object.fromEntries(required.map((name) => {
    const value = limits[name]
    if (!Number.isInteger(value) || value < 0) throw new Error(`invalid ${name}`)
    return [name, value]
  }))
  return budget
}

export function clockNow(now, fallback) {
  if (typeof now === 'function') return now()
  if (typeof now === 'string') return now
  return fallback ?? isoNow(now)
}

export function elapsedExceeded(budget, startedAt, now) {
  const elapsed = Date.parse(clockNow(now)) - Date.parse(startedAt)
  return Number.isFinite(elapsed) && elapsed > budget.elapsedMs
}

export function canAfford({ budget, used, startedAt, now, runs = 0, files = 0, bytes = 0 }) {
  if (elapsedExceeded(budget, startedAt, now)) return { ok: false, reason: 'elapsed-ms' }
  if (used.runs + runs > budget.maxRuns) return { ok: false, reason: 'max-runs' }
  if (used.files + files > budget.maxFiles) return { ok: false, reason: 'max-files' }
  if (used.bytes + bytes > budget.maxBytes) return { ok: false, reason: 'max-bytes' }
  return { ok: true, reason: null }
}

export function sourceContractOf(names = []) {
  const base = names.map((name) => String(name).split(/[/\\]/).pop())
  if (base.includes('coverage_execution_manifest.json') && base.includes('coverage_v3_unit_journal.json')) {
    return 'v3-manifest-journal'
  }
  if (names.some((name) => name.includes('/attempts/') && name.endsWith('result.json'))) {
    return 'legacy-scenario-attempts'
  }
  if (names.some((name) => name.endsWith('check_journal.json'))) return 'v2-check-journal'
  if (base.includes('coverage_report.json')) return 'unsupported-format'
  return 'unsupported-format'
}

export function isScenarioMember(relativePath) {
  return /(?:^|\/)scenarios\/[^/]+\/(meta\.json|result\.json|attempts\/\d+\/result\.json)$/.test(relativePath)
}

export function resolveContainedLocator({ sourceRoot, locator, realpathSync = defaultRealpathSync }) {
  if (locator == null || String(locator).length === 0) return { ok: false, reason: 'missing-locator' }
  const raw = String(locator)
  if (!isAbsolute(raw) && raw.split(/[/\\]/).includes('..')) return { ok: false, reason: 'traversal' }
  const rootReal = realpathSync(sourceRoot)
  if (isAbsolute(raw)) {
    let targetReal = raw
    try { targetReal = realpathSync(raw) } catch { targetReal = raw }
    const rel = relative(rootReal, targetReal)
    if (rel.startsWith('..') || isAbsolute(rel)) return { ok: false, reason: 'outside-root' }
    return { ok: true, reason: null, path: targetReal, relative: rel }
  }
  const resolved = resolve(rootReal, raw)
  let targetReal = resolved
  try { targetReal = realpathSync(resolved) } catch { targetReal = resolved }
  const rel = relative(rootReal, targetReal)
  if (rel.startsWith('..') || isAbsolute(rel)) return { ok: false, reason: 'outside-root' }
  return { ok: true, reason: null, path: resolved, relative: relative(rootReal, resolved) }
}

export function featureRunsPath(sourceRoot, skill, featureKey) {
  return join(sourceRoot, skill, featureKey, 'runs')
}

export function runLocator(skill, featureKey, runId) {
  return `${skill}/${featureKey}/runs/${runId}`
}

export function parseJsonBytes(bytes) {
  try {
    return JSON.parse(bytes.toString('utf8'))
  } catch {
    return null
  }
}

export function sourceDigest(files) {
  return files.map((file) => `${file.relativePath}:${file.sha256}`).sort().join('\n')
}

export function historyFromFiles(files, { runFolderId, runId, runKey }) {
  const byName = new Map(files.map((file) => [file.relativePath.split('/').pop(), file]))
  const names = files.map((file) => file.relativePath.split('/').pop()).concat(files.map((file) => file.relativePath))
  const contract = sourceContractOf(names)
  const run = parseJsonBytes(byName.get('run.json')?.bytes) ?? {}
  const report = parseJsonBytes(byName.get('coverage_report.json')?.bytes)
  const attempts = files
    .filter((file) => file.relativePath.endsWith('result.json') && file.relativePath.includes('/scenarios/'))
    .map((file) => legacyAttempt(file, runFolderId))
  return {
    sourceContract: contract,
    manifest: parseJsonBytes(byName.get('coverage_execution_manifest.json')?.bytes),
    journal: parseJsonBytes(byName.get('coverage_v3_unit_journal.json')?.bytes),
    run: { ...run, runFolderId, runId: run.run_id ?? runId, runKey: run.run_key ?? runKey },
    summary: report?.summary ?? report?.totals ?? null,
    attempts: contract === 'legacy-scenario-attempts' ? attempts : [],
    files: files.map((file) => ({ locator: file.relativePath, sha256: file.sha256, byteLength: file.byteLength })),
  }
}

function legacyAttempt(file, runFolderId) {
  const parsed = parseJsonBytes(file.bytes) ?? {}
  const parts = file.relativePath.split('/')
  const attemptIndex = parts.lastIndexOf('attempts')
  const ordinal = attemptIndex >= 0 ? Number(parts[attemptIndex + 1]) : parsed.attempt ?? 1
  return {
    scenarioId: parsed.scenario_id ?? null,
    checkId: parsed.check_results?.[0]?.check_id ?? parsed.scenario_id ?? null,
    check_results: parsed.check_results,
    result: parsed.status ?? parsed.result,
    completedAt: parsed.completed_at ?? null,
    attempt: Number.isInteger(ordinal) ? ordinal : 1,
    locator: file.relativePath,
    locators: [file.relativePath],
    contentDigest: file.sha256,
    runFolderId,
  }
}

export function memberRelative(rootReal, path) {
  return relative(rootReal, path)
}
