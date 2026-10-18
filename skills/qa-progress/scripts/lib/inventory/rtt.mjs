// Independent RTT membership (spec R01/R10, AC20). Dispositions stay visible
// without a saved FC result or participation label.
const DISPOSITIONS = ['eligible', 'skipped', 'cannot-check', 'no-artifact']

export function projectRtt(member) {
  const known = DISPOSITIONS.includes(member.disposition)
  return { issueId: String(member.issueId), key: member.key,
    membership: known ? 'member' : 'unknown', reason: known ? `rtt-${member.disposition}` : 'rtt-disposition-unknown',
    disposition: known ? member.disposition : 'unknown',
    workIds: Array.isArray(member.workIds) ? member.workIds.map(String) : [],
    selection: { basis: member.selection?.basis ?? 'daily-rtt-eligible',
      notInferredFrom: member.selection?.notInferredFrom ?? ['customer-rca', 'feature-obligations', 'automation-prs'] },
    skipReason: member.skipReason ?? null, detail: member.reason ?? null }
}
