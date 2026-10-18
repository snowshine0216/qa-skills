// Sourced PR classification (title first, then plan/body/diff/review) and links.
const CLASSIFICATIONS = ['maintenance', 'new-feature', 'mixed', 'unknown']
const BASES = ['title', 'plan', 'body', 'diff', 'review']
const RELATIONS = ['replaced-by', 'replaces', 'backport-of', 'delivers', 'linked-evidence']
const isText = value => typeof value === 'string' && value.trim() !== ''
const invalid = () => { throw new Error('INVALID_RECORD') }

const validPr = record => isText(record.repository) && Number.isInteger(record.number)

export function assertClassification(record) {
  const allowed = ['type', 'repository', 'number', 'classification', 'basis', 'evidenceRef']
  if (Object.keys(record).some(key => !allowed.includes(key)) || !validPr(record) ||
    !CLASSIFICATIONS.includes(record.classification) || !BASES.includes(record.basis)) invalid()
  return { ...record, evidenceRef: record.evidenceRef ?? null }
}

export function assertLink(record) {
  const allowed = ['type', 'repository', 'number', 'relation', 'target']
  if (Object.keys(record).some(key => !allowed.includes(key)) || !validPr(record) || !RELATIONS.includes(record.relation) ||
    !isText(record.target?.kind)) invalid()
  return record
}
