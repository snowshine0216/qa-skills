const copyList = (value) => [...value]

const labeledList = (record, draft, field) => (
  record[field].length > 0 ? copyList(record[field]) : copyList(draft[field])
)

export function recordWithDraft(record, draft) {
  if (!draft) return record
  const rcaFromRecord = record.rcaClass != null
  return {
    ...record,
    deliverySurface: labeledList(record, draft, 'deliverySurface'),
    capability: labeledList(record, draft, 'capability'),
    rcaClass: rcaFromRecord ? record.rcaClass : draft.rcaClass,
    rcaGist: rcaFromRecord ? record.rcaGist : draft.rcaGist,
  }
}

export function applyDrafts(records, drafts) {
  const byKey = new Map((drafts ?? []).map((draft) => [draft.key, draft]))
  return records.map((record) => recordWithDraft(record, byKey.get(record.key)))
}
