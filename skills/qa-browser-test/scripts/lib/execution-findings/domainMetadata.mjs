import { CATEGORY_DIRS } from './model.mjs'

const states = ['open', 'recovered', 'resolved', 'closed']
const modes = ['normal', 'v3', 'edited_plan']
// Existing scheduler/progress dispositions, including legacy spelling variants.
const dispositions = ['pending', 'running', 'in_progress', 'pass', 'fail', 'blocked', 'unsupported', 'conditional',
  'deferred', 'manual_required', 'manual_only', 'manual-only', 'out_of_scope', 'skipped', 'cancelled',
  'degraded', 'reference', 'no-result', 'unknown']
const schemas = ['qbt-execution-finding/v1', 'qbt-execution-findings-index/v1']
export function preserveDomainMetadata(original, redacted) {
  return { ...redacted,
    ...(Object.hasOwn(CATEGORY_DIRS, original.category) ? { category: original.category } : {}),
    ...(states.includes(original.state) ? { state: original.state } : {}),
    ...(dispositions.includes(original.original_disposition) ? { original_disposition: original.original_disposition } : {}),
    ...(schemas.includes(original.schema_version) ? { schema_version: original.schema_version } : {}),
    ...(original.provenance?.kind === 'reconstructed' ? { provenance: { ...redacted.provenance, kind: 'reconstructed' } } : {}),
    ...(modes.includes(original.context?.mode) ? { context: { ...redacted.context, mode: original.context.mode } } : {}),
    ...(redacted.related_records ? { related_records: redacted.related_records.map((row, index) => ({ ...row,
      ...(Object.hasOwn(CATEGORY_DIRS, original.related_records[index].category) ? { category: original.related_records[index].category } : {}) })) } : {}) }
}
