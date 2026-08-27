// Pure retry-flag validation shared by direct unit-commit CLI handlers.

export function parseAttemptArg(raw, { flag = '--attempt' } = {}) {
  if (raw === undefined || raw === null || String(raw).trim() === '') {
    return { ok: false, reason: `${flag} is required and must be a positive integer`, flag }
  }
  const text = String(raw).trim()
  if (!/^\d+$/.test(text)) {
    return { ok: false, reason: `${flag} must be a positive integer, got "${text}"`, flag }
  }
  const value = Number.parseInt(text, 10)
  if (value < 1) return { ok: false, reason: `${flag} must be >= 1, got "${text}"`, flag }
  return { ok: true, value }
}

export function resolveCommitRetry({ attempt: rawAttempt, generation: rawGeneration }) {
  const flag = rawAttempt === undefined ? '--generation' : '--attempt'
  const retry = parseAttemptArg(rawAttempt ?? rawGeneration ?? 1, { flag })
  if (!retry.ok || rawAttempt === undefined || rawGeneration === undefined) return retry

  const generation = parseAttemptArg(rawGeneration, { flag: '--generation' })
  if (!generation.ok) return generation
  if (retry.value === generation.value) return retry
  return {
    ok: false,
    reason: `--attempt ${retry.value} conflicts with --generation ${generation.value}`,
    conflict: true,
  }
}
