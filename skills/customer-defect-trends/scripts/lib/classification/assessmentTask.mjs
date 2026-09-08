import { ASSESSMENT_SCHEMA_VERSION } from './schema.mjs'

export function buildAssessmentTask({ snapshotId, keys = [], lookups = {} } = {}) {
  return [
    `# Assessment draft for snapshot ${snapshotId}`,
    '',
    'Write one terminal assessment per active key.',
    `Output schema is ${ASSESSMENT_SCHEMA_VERSION}.`,
    'Do not use overlay draft schema. Do not persist Trends records.',
    '',
    '## Keys',
    JSON.stringify(keys),
    '',
    '## Evidence lookups',
    JSON.stringify(lookups),
    '',
    '## Output JSON',
    `schemaVersion ${ASSESSMENT_SCHEMA_VERSION}; one assessment object per key.`,
    'Write a JSON array of assessments to the output file.',
  ].join('\n')
}
