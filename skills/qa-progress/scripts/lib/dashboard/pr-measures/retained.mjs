import { canonicalJson } from '../../../../../../lib/q4-workflow/evidence/codec.mjs'
import { projectPrEvidence } from './normalize.mjs'
export function qualifiedPr(record, sources) {
  const revision = record.sourceRevisions.find(row => row.revision === record.selection.currentRevision)
  const source = sources.find(source => source.id === revision?.sourceId && source.sha256 === revision?.sourceSha256 &&
    source.path === revision?.sourcePath && source.envelope?.type === 'github-pr-evidence')
  const data = source?.envelope.prEvidence
  const item = data && projectPrEvidence(data).items.find(item => item.id === record.id)
  const latest = sources.find(source => source.id === record.prRead?.sourceId)?.envelope?.prEvidence?.entries.find(entry => entry.number === item?.pr.number)
  const selected = data?.entries.find(entry => entry.number === item?.pr.number)
  const status = latest ?? selected
  return { ...record, pr: item ? { ...item.pr, readState: latest ? latest.readState : record.prRead && !latest ? 'unavailable' : status?.readState,
    lastGoodObservedAt: status?.lastGoodObservedAt ?? null, lastRead: record.prRead } : null, bound: Boolean(item && canonicalJson(item) === canonicalJson(revision.item)) }
}
