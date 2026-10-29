import { readFile } from 'node:fs/promises'

const hasValues = (value) => Array.isArray(value) && value.length > 0

export function validateRetrievalCase(record) {
  return [
    [Boolean(record?.case_id), 'missing_case_id'],
    [Boolean(record?.query), 'missing_query'],
    [hasValues(record?.positives) || record?.expected_empty === true, 'missing_positive_label'],
    [hasValues(record?.negatives), 'missing_negative_label'],
    [Boolean(record?.as_of), 'missing_as_of'],
    [Boolean(record?.source_snapshot_id), 'missing_source_snapshot'],
    [Boolean(record?.knowledge_snapshot_id), 'missing_knowledge_snapshot'],
  ].filter(([valid]) => !valid).map(([, error]) => error)
}

export async function loadCaseFile(path) {
  const parsed = JSON.parse(await readFile(path, 'utf8'))
  if (!Array.isArray(parsed.cases)) throw new Error(`case file has no cases array: ${path}`)
  const errors = parsed.cases.flatMap((record) => validateRetrievalCase(record).map((error) => `${record.case_id || 'unknown'}:${error}`))
  if (errors.length) throw new Error(`invalid retrieval cases: ${errors.join(', ')}`)
  return parsed
}
