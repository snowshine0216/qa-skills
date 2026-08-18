// Classify Grok/Codex/Claude managed checkouts. Pure: no I/O.
//
// A standalone clone under these prefixes has its own .git, so
// --git-common-dir's parent is the clone. That clone is never the data root.

export const MANAGED_CHECKOUT_MARKERS = Object.freeze([
  '/.grok/worktrees/',
  '/.codex/worktrees/',
  '/.claude/worktrees/',
])

export function isManagedCheckout(path) {
  const normalized = String(path ?? '').replaceAll('\\', '/')
  return MANAGED_CHECKOUT_MARKERS.some(marker => normalized.includes(marker))
}

export function walkManagedSource(path, lookup) {
  if (!isManagedCheckout(path)) return path
  const seen = new Set()
  let current = path
  while (isManagedCheckout(current)) {
    if (seen.has(current)) return current
    seen.add(current)
    const next = typeof lookup === 'function' ? lookup(current) : undefined
    if (next == null || next === '') return undefined
    if (next === current) return next
    if (!isManagedCheckout(next)) return next
    current = next
  }
  return current
}
