// PURE: local-green iff WDIO exit 0 and [BCED-5250_01]–_05 all 👉✅.
export const LOCAL_GREEN_PREFIXES = Object.freeze([
  '[BCED-5250_01]',
  '[BCED-5250_02]',
  '[BCED-5250_03]',
  '[BCED-5250_04]',
  '[BCED-5250_05]',
])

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

export function evaluateLocalGreen({ exitCode, stdout }) {
  const issues = []
  if (exitCode !== 0) issues.push(`WDIO exited ${exitCode}`)
  for (const prefix of LOCAL_GREEN_PREFIXES) {
    issues.push(...issuesForPrefix(stdout, prefix))
  }
  if (issues.length === 0) return { green: true, reason: 'local-green' }
  return { green: false, reason: issues.join('; ') }
}
