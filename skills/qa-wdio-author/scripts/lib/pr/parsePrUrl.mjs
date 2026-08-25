// PURE: first PR URL from `gh pr create` stdout or `gh pr list` JSON.
export function parsePrUrl(stdout) {
  const text = String(stdout ?? '').trim()
  if (!text) return ''
  const first = text.split('\n')[0].trim()
  if (/^https?:\/\//i.test(first)) return first
  try {
    const parsed = JSON.parse(text)
    if (Array.isArray(parsed) && parsed[0]?.url) return String(parsed[0].url)
    if (parsed?.url) return String(parsed.url)
  } catch {
    // not JSON
  }
  const match = text.match(/https:\/\/github\.com\/[^\s]+/)
  return match ? match[0] : ''
}
