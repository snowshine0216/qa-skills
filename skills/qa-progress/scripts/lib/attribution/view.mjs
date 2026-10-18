// Pure operational attribution view (spec R09 operational attribution, AC07/AC08).
const CREDITING_BASES = ['substantive-activity', 'explicit-delegation']
const AXES = ['discovery', 'filing', 'assistance']
const byFinding = (left, right) => left.findingId.localeCompare(right.findingId, 'en', { numeric: true })
const countBy = (items, keys, valueOf) => Object.fromEntries(keys.map(key => [key, items.filter(item => valueOf(item) === key).length]))

function reconciliationGroups(findings) {
  const confirmed = findings.filter(finding => finding.disposition === 'confirmed-new')
  const keys = [...new Set(confirmed.map(finding => finding.issue.key))]
  const grouped = keys.map(issueKey => ({ issueKey, findingIds: confirmed.filter(finding => finding.issue.key === issueKey)
    .map(finding => finding.findingId).sort() })).filter(group => group.findingIds.length > 1)
    .map(group => ({ ...group, reason: 'uncertain-duplicate' }))
  const declared = findings.filter(finding => finding.disposition === 'uncertain-duplicate')
    .map(finding => ({ issueKey: finding.issue.key, findingIds: [finding.findingId], reason: 'declared-uncertain-duplicate' }))
  return [...grouped, ...declared]
}

function personalCredit(unique) {
  const entries = unique.flatMap(finding => AXES.flatMap(axis => finding[axis].people.map(person => ({ finding, axis, person }))))
  const established = entries.filter(entry => CREDITING_BASES.includes(entry.person.basis)).map(({ finding, axis, person }) =>
    ({ findingId: finding.findingId, axis, accountId: person.accountId, provenance: finding.provenance.kind }))
  const notEstablished = entries.filter(entry => !CREDITING_BASES.includes(entry.person.basis)).map(({ finding, axis, person }) =>
    ({ findingId: finding.findingId, axis, accountId: person.accountId, reason: `${person.basis}-alone` }))
  return { established, notEstablished }
}

function shares(unique) {
  const known = unique.filter(finding => finding.discovery.mode !== 'unknown')
  const ratio = mode => (known.length === 0 ? null : known.filter(finding => finding.discovery.mode === mode).length / known.length)
  const aiOnly = ratio('ai'), joint = ratio('joint')
  return { overall: { state: 'unavailable', reason: 'reviewed-membership-incomplete' },
    conditional: { label: 'conditional-on-known-attribution', known: known.length, unknown: unique.length - known.length,
      aiOnly, joint, aiInvolved: aiOnly === null ? null : aiOnly + joint } }
}

export function attributionView(findings) {
  const sorted = [...findings].sort(byFinding)
  const reconciliation = reconciliationGroups(sorted)
  const pending = new Set(reconciliation.flatMap(group => group.findingIds))
  const unique = sorted.filter(finding => finding.disposition === 'confirmed-new' && !pending.has(finding.findingId))
  return { findings: sorted, reconciliation,
    discoveries: { unique, byMode: countBy(unique, ['human', 'ai', 'joint', 'customer', 'unknown'], finding => finding.discovery.mode) },
    filing: { issues: new Set(unique.map(finding => finding.issue.key)).size,
      byMode: countBy(unique, ['human', 'ai', 'joint', 'unknown'], finding => finding.filing.mode) },
    assistance: { byMode: countBy(unique, ['human', 'ai', 'joint', 'unknown'], finding => finding.assistance.mode) },
    retained: { duplicates: sorted.filter(finding => ['duplicate', 'already-known'].includes(finding.disposition)),
      rejected: sorted.filter(finding => finding.disposition === 'rejected') },
    personalCredit: personalCredit(unique), shares: shares(unique),
    limits: 'No recall claim; attempts, tests, reviews and usage are never inferred from attribution.' }
}
