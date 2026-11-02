import { candidateTable, candidateClock } from '../results/candidates.mjs'
// Only bound native report/finding bytes are inputs here. This parser grants no acquisition authority.
export function readCandidateSection({ text, filePath, run, findingText, lineageOf = () => ({}) }) {
  const table = candidateTable({ text, filePath })
  return table.rows.map(row => {
    const target = /\]\((findings\/issues\/I-\d+\.md)\)/.exec(row.finding)?.[1]
    const finding = target ? findingText(target) : null
    const lineage = lineageOf(row.id)
    const origin = lineage.originalCandidate
    const clock = candidateClock(origin ? { ...row, id: origin.id } : row, table, origin?.run ?? run)
    const field = name => new RegExp(`^- (?:${name}):[ \\t]*(.+)$`, 'm').exec(finding?.text ?? '')?.[1] ?? null
    return { id: row.id, finding: row.finding, severity: row.severity,
      value: { verdict: row.verdict, reason: row.reason }, jira: row.jira,
      run, ...clock, lineage, findingSource: finding?.path ?? null, findingHash: finding?.sha256 ?? null,
      technicalAssessment: field('Kind/state|Kind'), recordedText: field('Recorded'),
      linkageConfidence: finding ? 'exact native reference' : 'unproven',
      code: lineage.code ?? (!/^DC-\d+$/.test(row.id) || !finding ? 'CANDIDATE_FINDING_UNBOUND' : clock.code) }
  })
}
