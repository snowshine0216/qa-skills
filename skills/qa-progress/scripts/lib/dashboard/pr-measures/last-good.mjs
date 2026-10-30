import { qualifiedPr } from './retained.mjs'

// Reuse retained selection and envelope binding; never order facts by a failed read.
export function retainedPrs({ records = [], sources = [] } = {}) {
  return records.filter(record => record.kind === 'pull-request' && record.selection.state !== 'ambiguous')
    .map(record => qualifiedPr(record, sources)).filter(record => record.bound)
    .map(record => record.pr)
}
