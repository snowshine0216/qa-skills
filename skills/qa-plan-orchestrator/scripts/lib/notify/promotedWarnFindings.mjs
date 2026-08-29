// PURE: list promoted-table status:warn Change-impact findings, or throw.
import { parseFindings } from '../changeImpact/parseFindings.mjs'

export const UNPARSEABLE_FINDINGS_ERROR =
  'Change-impact findings table missing or unparseable after promote'

const MIDDLE_DOT = '·'

export function extractPromotedWarnFindings({ planText, generator } = {}) {
  if (generator === 'comprehensive') return []
  const parsed = parseFindings(planText)
  if (!parsed.present || !parsed.parseable) {
    throw new Error(UNPARSEABLE_FINDINGS_ERROR)
  }
  return parsed.rows
    .filter((row) => row.status === 'warn')
    .map((row) => ({
      change_id: row.change_id,
      kind: row.kind,
      subject: row.subject,
    }))
}

export function formatWarnFindingsCardText(warnFindings) {
  const atoms = Array.isArray(warnFindings) ? warnFindings : []
  const heading = `⚠️ **Change-impact findings**: ${atoms.length} unmet on open PRs. See ## Change-impact findings.`
  const bullets = atoms.map((atom) => (
    `- ${atom.change_id} ${MIDDLE_DOT} ${atom.kind} ${MIDDLE_DOT} ${atom.subject}`
  ))
  return [heading, '', ...bullets].join('\n')
}
