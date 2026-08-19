import { isAbsolute, join, relative, resolve } from 'node:path'

export const TERMINAL_WIKI_STATUSES = Object.freeze(['compiled', 'skipped', 'failed'])

export function defaultWikiGeneration() {
  return {
    status: 'not_started',
    reason: null,
    error: null,
    manifest_path: null,
    llm_output_path: null,
    article_snapshot_path: null,
    article_sha256: null,
    article_title: null,
    canonical_article_path: null,
    started_at: null,
    pending_at: null,
    completed_at: null,
    recovered_from_legacy_pending: false,
  }
}

export function isTerminalWikiStatus(status) {
  return TERMINAL_WIKI_STATUSES.includes(status)
}

export function isPendingWikiResume(run) {
  if (!run) return false
  if (run.wiki_generation?.status === 'pending') return true
  return Boolean(run.wiki_pending_llm_output_file || run.wiki_pending_manifest_path)
}

export function confineRunRelativePath(runDir, absPath) {
  if (!runDir || !absPath) return null
  const rel = relative(resolve(runDir), resolve(String(absPath)))
  if (!rel || rel.startsWith('..') || isAbsolute(rel)) return null
  return rel.replaceAll('\\', '/')
}

export function resolveWikiLlmOutputFile(run, runDir) {
  const confined = run?.wiki_generation?.llm_output_path
  if (confined) return join(runDir, confined)
  return run?.wiki_pending_llm_output_file || null
}

export function resolveWikiManifestPath(run, runDir) {
  const confined = run?.wiki_generation?.manifest_path
  if (confined) return join(runDir, confined)
  return run?.wiki_pending_manifest_path || null
}

export function pendingWikiCompileCoords(run, runDir) {
  return {
    manifestPath: resolveWikiManifestPath(run, runDir),
    outputFile: resolveWikiLlmOutputFile(run, runDir),
  }
}

export function mapLegacyWikiFields(run) {
  const gen = run?.wiki_generation
  if (!gen || gen.status === 'not_started') {
    return {
      wiki_pending_llm_output_file: run?.wiki_pending_llm_output_file ?? null,
      wiki_pending_manifest_path: run?.wiki_pending_manifest_path ?? null,
      wiki_compiled_article_path: run?.wiki_compiled_article_path ?? null,
    }
  }
  return {
    wiki_pending_llm_output_file: gen.status === 'pending'
      ? (run.wiki_pending_llm_output_file ?? gen.llm_output_path ?? null)
      : null,
    wiki_pending_manifest_path: gen.status === 'pending'
      ? (run.wiki_pending_manifest_path ?? gen.manifest_path ?? null)
      : null,
    wiki_compiled_article_path: gen.canonical_article_path ?? run?.wiki_compiled_article_path ?? null,
  }
}

export function migrateLegacyWikiGeneration(run, runDir) {
  const existing = run?.wiki_generation
  if (existing?.status && existing.status !== 'not_started') return existing
  const legacyLlm = run?.wiki_pending_llm_output_file
  const legacyManifest = run?.wiki_pending_manifest_path
  if (!legacyLlm && !legacyManifest) return existing ?? defaultWikiGeneration()
  return applyWikiTransition(defaultWikiGeneration(), {
    status: 'pending',
    manifest_path: confineRunRelativePath(runDir, legacyManifest),
    llm_output_path: confineRunRelativePath(runDir, legacyLlm),
    recovered_from_legacy_pending: true,
    now: new Date().toISOString(),
  })
}

function isStickyCompiledWiki(prior, patch) {
  return prior.status === 'compiled' && patch.force !== true
}

function stampWikiTransitionTimes(next, now) {
  const stamped = { ...next }
  if (stamped.status === 'pending') {
    stamped.started_at = stamped.started_at ?? now
    stamped.pending_at = now ?? stamped.pending_at
  }
  if (isTerminalWikiStatus(stamped.status)) {
    stamped.completed_at = now ?? stamped.completed_at
  }
  return stamped
}

export function applyWikiTransition(current, patch) {
  const prior = { ...defaultWikiGeneration(), ...current }
  if (isStickyCompiledWiki(prior, patch)) return prior
  const next = applyWikiPatch(prior, patch)
  return stampWikiTransitionTimes(next, patch.now ?? null)
}

function applyWikiPatch(prior, patch) {
  const keys = [
    'status', 'reason', 'error', 'manifest_path', 'llm_output_path',
    'article_snapshot_path', 'article_sha256', 'article_title',
    'canonical_article_path', 'recovered_from_legacy_pending',
  ]
  const next = { ...prior }
  for (const key of keys) {
    if (patch[key] !== undefined) next[key] = patch[key]
  }
  if (next.status !== 'pending' && next.status !== 'not_started') return next
  return {
    ...next,
    error: patch.error !== undefined ? next.error : null,
    reason: patch.reason !== undefined ? next.reason : null,
  }
}

export function assignWikiGeneration(run, patch) {
  run.wiki_generation = applyWikiTransition(run.wiki_generation, patch)
  if (isTerminalWikiStatus(run.wiki_generation.status)) {
    run.wiki_pending_llm_output_file = null
    run.wiki_pending_manifest_path = null
    run.wiki_compiled_article_path = run.wiki_generation.canonical_article_path ?? null
  }
  return run.wiki_generation
}

export function sanitizePersistedError(error) {
  if (error == null) return null
  const code = typeof error === 'object' && typeof error.code === 'string' ? error.code : null
  const raw = error instanceof Error
    ? error.message
    : typeof error === 'string' ? error : String(error?.message ?? error)
  const first = String(raw).split(/config=|headers=/)[0].split('\n')[0].trim()
  const short = [code, first].filter(Boolean).join(': ')
  return redactSecretFragments(short).slice(0, 300)
}

function redactSecretFragments(text) {
  return text
    .replace(/SENTINEL_[A-Z0-9_]+/g, '[redacted]')
    .replace(/(secret|token|password|authorization|app_secret|appSecret|app_id|appId)["']?\s*[:=]\s*["']?[^,\s}"']+/gi, '$1=[redacted]')
    .replace(/Bearer\s+\S+/gi, 'Bearer [redacted]')
}
