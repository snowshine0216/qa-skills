import { dirname, isAbsolute, relative, resolve, sep } from 'node:path'
import { optionalText, portable } from './evidence.mjs'
const links = text => [...text.matchAll(/\]\(([^)\s]+)\)/g)].map(match => match[1])
function localPath(root, directory, target) {
  if (/^[a-z][a-z0-9+.-]*:/i.test(target) || target.startsWith('#')) return null
  const path = resolve(directory, target), local = relative(root, path)
  if (isAbsolute(target) || local === '..' || local.startsWith(`..${sep}`) || isAbsolute(local)) {
    throw new Error('candidate evidence reference outside qa-plans root')
  }
  return path
}
const field = (text, label) => new RegExp(`^-? ?${label}:\\s*(.+)$`, 'm').exec(text)?.[1]?.trim() ?? null
async function candidateEvidence(root, runDir, row) {
  const target = links(row.finding).find(value => value.startsWith('findings/issues/'))
  const path = target ? localPath(root, runDir, target) : null
  const text = path ? await optionalText(runDir, path) : null
  const relatedRefs = text ? links(text).map(value => localPath(root, dirname(path), value))
    .filter(Boolean).map(value => portable(root, value)) : []
  return { id: row.id, finding: row.finding, severity: row.severity, humanVerdict: row.verdict,
    reason: row.reason, jira: row.jira, sourceRef: path ? portable(root, path) : null,
    title: text ? /^#\s+(.+)$/m.exec(text)?.[1]?.trim() ?? null : null,
    technicalAssessment: text ? field(text, 'Kind/state') ?? field(text, 'Kind') : null,
    recordedAt: text ? field(text, 'Recorded') : null, relatedRefs: [...new Set(relatedRefs)].sort() }
}
export const readCandidateEvidence = (root, runDir, rows) =>
  Promise.all(rows.map(row => candidateEvidence(root, runDir, row)))
