// PURE: local-green iff WDIO exit 0 and each selected case id is 👉✅.

const SKIP_RE = /\b(pending|excluded|skipped)\b/i

const prefixLines = (stdout, prefix) => String(stdout ?? '')
  .split(/\r?\n/)
  .filter((line) => line.includes(prefix))

function issuesForPrefix(stdout, prefix) {
  const lines = prefixLines(stdout, prefix)
  if (lines.some((line) => line.includes('👉🚫'))) return [`${prefix} is 👉🚫`]
  if (lines.some((line) => SKIP_RE.test(line))) return [`${prefix} is Jasmine-skipped`]
  if (!lines.some((line) => line.includes('👉✅'))) return [`missing 👉✅ for ${prefix}`]
  return []
}

function prefixesFor(caseIds) {
  const ids = Array.isArray(caseIds)
    ? caseIds.filter((id) => String(id ?? '').trim() !== '')
    : []
  return ids.map((id) => `[${id}]`)
}

export function evaluateLocalGreen({ exitCode, stdout, caseIds }) {
  const issues = []
  if (exitCode !== 0) issues.push(`WDIO exited ${exitCode}`)
  const prefixes = prefixesFor(caseIds)
  if (prefixes.length === 0) issues.push('no selected case ids')
  for (const prefix of prefixes) {
    issues.push(...issuesForPrefix(stdout, prefix))
  }
  if (issues.length === 0) return { green: true, reason: 'local-green' }
  return { green: false, reason: issues.join('; ') }
}
