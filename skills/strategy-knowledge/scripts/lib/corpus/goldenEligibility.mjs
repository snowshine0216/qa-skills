const isXmind = attachment => attachment.media_type === 'application/x-xmind'
  || String(attachment.title ?? '').toLowerCase().endsWith('.xmind')
const sameVersion = (left, right) => String(left.attachment_id) === String(right.attachment_id)
  && Number(left.attachment_version) === Number(right.attachment_version)
const completeLineage = record => Boolean(
  record.output_path && record.hashes?.source_sha256 && record.hashes?.derived_sha256,
)
const usable = record => ['converted', 'repaired'].includes(record?.status) && completeLineage(record)
const excluded = record => ['waived', 'excluded'].includes(record?.status) && record.approved === true

const blockerFor = (attachment, record) => ({
  attachment_id: attachment.attachment_id,
  code: record && ['converted', 'repaired'].includes(record.status) ? 'incomplete-lineage' : 'xmind-unresolved',
  status: record?.status ?? 'missing-ingest-record',
})

export function classifyGoldenEligibility({ page, ingestRecords }) {
  const xmind = (page.attachments ?? []).filter(isXmind)
  if (!xmind.length) return { status: 'skipped', skip_reason: 'no-xmind-source', usable_roots: 0, xmind_roots: 0, blockers: [] }
  const joined = xmind.map(attachment => ({
    attachment,
    record: (ingestRecords ?? []).find(record => sameVersion(attachment, record)),
  }))
  const usableRecords = joined.filter(row => usable(row.record))
  const blockers = joined.filter(row => !usable(row.record) && !excluded(row.record))
    .map(row => blockerFor(row.attachment, row.record))
  if (!usableRecords.length || blockers.length) return {
    status: 'skipped', skip_reason: 'xmind-unresolved', usable_roots: usableRecords.length,
    xmind_roots: xmind.length, blockers,
  }
  return {
    status: 'candidate', usable_roots: usableRecords.length, xmind_roots: xmind.length,
    excluded_roots: joined.filter(row => excluded(row.record)).length, blockers: [],
  }
}
