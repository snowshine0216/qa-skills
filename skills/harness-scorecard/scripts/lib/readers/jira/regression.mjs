// The Jira "Regression" option (owner 2026-11-17) → 'yes' | 'new-feature' | 'no' | 'other' | null. Pure.
// Yes = a regression the automation pipeline caught (Automation review); "Found by new feature
// testing" = New feature test. Matched by option id first, then by its value, so a renamed option
// still reads. Only this small fixed value is stored, never the option text.
const BY_ID = Object.freeze({ 10020: 'yes', 10384: 'new-feature', 10021: 'no' })

const byValue = (value) => {
  if (/^\s*yes\s*$/i.test(value)) return 'yes'
  if (/new feature/i.test(value)) return 'new-feature'
  return /^\s*no\s*$/i.test(value) ? 'no' : 'other'
}

const optionOf = (raw) => (Array.isArray(raw) ? raw.find((o) => o !== null && o !== undefined) : raw)

export const regressionOf = (fields, id) => {
  if (!id) return null
  const option = optionOf(fields[id])
  if (option === null || option === undefined) return null
  if (typeof option !== 'object') return 'other'
  return BY_ID[option.id] ?? (typeof option.value === 'string' ? byValue(option.value) : 'other')
}
