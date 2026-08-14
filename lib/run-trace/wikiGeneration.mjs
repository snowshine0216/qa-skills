// Pure projection of run.wiki_generation for the report and dashboard view.
// Never copies article body bytes; only a run-relative snapshot path is openable.

const isObject = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value)
const orNull = (value) => (value === undefined || value === null ? null : value)

export function runRelativePath(value) {
  if (typeof value !== 'string') return null
  const normalized = value.replaceAll('\\', '/')
  if (!normalized || normalized.startsWith('/') || normalized.includes('://')) return null
  const parts = normalized.split('/')
  if (parts.some((part) => part === '' || part === '.' || part === '..')) return null
  return normalized
}

export function wikiGenerationOf(runJson) {
  const structured = projectStructuredWiki(runJson?.wiki_generation)
  if (structured) return structured
  return projectLegacyWiki(runJson)
}

export function cloneWikiGeneration(value) {
  return projectStructuredWiki(value)
}

function projectStructuredWiki(value) {
  if (!isObject(value)) return null
  if (!value.status || value.status === 'not_started') return null
  return projectWikiFields(value)
}

function projectLegacyWiki(runJson) {
  if (!runJson || typeof runJson !== 'object') return null
  if (runJson.wiki_pending_llm_output_file || runJson.wiki_pending_manifest_path) {
    return projectWikiFields({ status: 'pending', recovered_from_legacy_pending: true })
  }
  if (runJson.wiki_compiled_article_path) {
    return projectWikiFields({
      status: 'compiled',
      canonical_article_path: runJson.wiki_compiled_article_path,
      recovered_from_legacy_pending: true,
    })
  }
  return null
}

function projectWikiFields(value) {
  return {
    status: orNull(value.status),
    reason: orNull(value.reason),
    error: sanitizeWikiError(value.error),
    article_title: orNull(value.article_title),
    article_sha256: orNull(value.article_sha256),
    article_snapshot_path: runRelativePath(value.article_snapshot_path),
    canonical_article_path: typeof value.canonical_article_path === 'string'
      ? value.canonical_article_path
      : null,
    recovered_from_legacy_pending: value.recovered_from_legacy_pending === true,
  }
}

export function sanitizeWikiError(error) {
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
