import { canonicalJson } from '../../../../../../lib/q4-workflow/evidence/codec.mjs'
import { qualifiedPr } from './retained.mjs'

function readerScope(descriptor) {
  if (!descriptor) return null
  return { ...descriptor, sourceReader:{ ...descriptor.sourceReader, approvedReviewer:null } }
}
// Reuse retained selection and envelope binding; never order facts by a failed read.
export function retainedPrs({ records = [], sources = [] } = {}, descriptor) {
  return records.filter(record => record.kind === 'pull-request' && record.selection.state !== 'ambiguous')
    .filter(record => !descriptor || sources.some(source => source.id === record.evidence.sourceId &&
      canonicalJson(readerScope(source.envelope?.prEvidence?.acquisition)) === canonicalJson(readerScope(descriptor))))
    .map(record => qualifiedPr(record, sources)).filter(record => record.bound)
    .map(record => record.pr)
}
