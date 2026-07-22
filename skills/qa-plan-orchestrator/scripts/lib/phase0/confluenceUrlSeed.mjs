// Batch-8 extraction from runPhase.mjs (phase0 service): the
// FQPO_SEED_CONFLUENCE_URL validation + safe-display helper. Moved verbatim,
// no behavior change.

// Returns scheme://host, or a truncated raw value when structural parsing fails.
// Prevents credential/token leakage from URLs like https://host?token=secret.
function safeUrlDisplay(raw) {
  try {
    const u = new URL(raw)
    return `${u.protocol}//${u.host}`
  } catch {
    return raw.length > 50 ? `${raw.slice(0, 50)}…` : raw
  }
}

// Exported so tests can exercise the real validation logic directly.
export function applySeedConfluenceUrl(task, rawEnvValue) {
  const envConfluenceUrl = String(rawEnvValue || '').trim()
  if (!envConfluenceUrl) return
  if (!/^https?:\/\//.test(envConfluenceUrl)) {
    throw new Error(`FQPO_SEED_CONFLUENCE_URL must be an http/https URL, got: "${safeUrlDisplay(envConfluenceUrl)}"`)
  }
  try { new URL(envConfluenceUrl) } catch {
    throw new Error(`FQPO_SEED_CONFLUENCE_URL is not a valid URL: "${safeUrlDisplay(envConfluenceUrl)}"`)
  }
  if (!task.seed_confluence_url) task.seed_confluence_url = envConfluenceUrl
}
