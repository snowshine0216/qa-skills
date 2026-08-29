// PURE: placeholder cells are not generator-visible mint evidence.
const PLACEHOLDERS = new Set(['', '—', '-', 'n/a', 'na', 'none', 'null'])

export function cellText(value) {
  return String(value ?? '').trim()
}

export function isCiteable(value) {
  return !PLACEHOLDERS.has(cellText(value).toLowerCase())
}
