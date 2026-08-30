// PURE: drop a trailing level-2 ## Usage section (heading through EOF).
export function stripTrailingUsageSection(markdown) {
  const text = String(markdown ?? '')
  const headingRe = /^##[ \t]+(.+?)[ \t]*$/gm
  let last = null
  for (const match of text.matchAll(headingRe)) last = match
  if (!last || String(last[1]).trim() !== 'Usage') return text
  const kept = text.slice(0, last.index).replace(/[ \t\r\n]+$/, '')
  return kept.length === 0 ? '' : `${kept}\n`
}
