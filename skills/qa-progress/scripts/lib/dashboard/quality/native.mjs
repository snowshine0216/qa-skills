import { candidateLineage } from '../../../../../../lib/qa-plans/run-reader/candidate-lineage.mjs'
import { dirname, posix } from 'node:path'
import { readCandidateSection } from '../../../../../../lib/qa-plans/run-reader/candidate-section.mjs'
import { verifiedBytes, sha256 } from '../source.mjs'
import { canonicalJson } from '../../../../../../lib/q4-workflow/evidence/codec.mjs'
export const candidateId = (namespace, run, id) => `feature-candidate:${sha256(canonicalJson([namespace, run, id]))}`
export function nativeCandidates({ root, directory, inventory, namespace, observedAt }) {
  const items = [], gaps = []
  const files = inventory.filter(entry => entry.kind === 'file')
  const read = path => {
    const entry = files.find(entry => entry.path === path)
    return entry ? { path: `${directory}/${path}`, sha256: entry.sha256,
      text: verifiedBytes(root, { path: `${directory}/${path}`, sha256: entry.sha256 }).toString('utf8') } : null
  }
  for (const file of files.filter(file => /^[^/]+\/runs\/[^/]+\/test-results\.md$/.test(file.path))) {
    const [feature, , name] = file.path.split('/'), run = `${feature}/${name}`
    try {
      const rows = readCandidateSection({ text: read(file.path).text, filePath: file.path, run,
        lineageOf: id => ({ ...candidateLineage(read(posix.join(dirname(file.path), 'run-context.json'))?.text, id), validationEvidence: files.filter(input => input.path.startsWith(`${dirname(file.path)}/audit/`)).map(input => ({ path: `${directory}/${input.path}`, sha256: input.sha256 })) }),
        findingText: target => read(posix.join(dirname(file.path), target)) })
      for (const row of rows) {
        const id = candidateId(namespace, run, row.id)
        items.push({ id, kind: 'feature-candidate', stream: 'feature-testing', key: `${run}/${row.id}`,
          eventTime: row.firstRecordedAt, observedAt, sourceRef: `${directory}/${file.path}`,
          candidate: { ...row, namespace, run, sourceHash: file.sha256 } })
        if (row.code) gaps.push({ code: row.code, key: `${run}/${row.id}`, action: 'Inspect retained candidate identity, finding and native clock binding; legacy chronology stays unknown.' })
      }
    } catch { gaps.push({ code: 'CANDIDATE_SECTION_INVALID', key: run, action: 'Repair the native candidate section; execution diagnostics remain independent.' }) }
  }
  return { items, gaps }
}
