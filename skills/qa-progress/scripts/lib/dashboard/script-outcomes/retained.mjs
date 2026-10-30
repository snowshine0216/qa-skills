import { normalizeScript } from './normalize.mjs'
import { canonicalJson } from '../../../../../../lib/q4-workflow/evidence/codec.mjs'
export function qualifyScriptRecord(record, sources) {
  if (record?.kind !== 'job-outcome') return record
  const revision = record.sourceRevisions.find(row => row.revision === record.selection.currentRevision)
  const source = sources.find(source => source.id === revision?.sourceId && source.path === revision?.sourcePath &&
    source.sha256 === revision?.sourceSha256 && source.envelope?.type === 'script-job-outcomes')
  const evidence = source?.envelope.scriptEvidence
  const item = evidence && normalizeScript(evidence.original, evidence.documents, source).items.find(item => item.id === record.id)
  const bound = item && canonicalJson(item) === canonicalJson(revision.item)
  const eligibility = bound ? record.eligibility : { state: 'excluded', code: 'SCRIPT_SOURCE_UNBOUND', reason: 'Recognized source-bound Script evidence is required.' }
  const value = record.effectiveValue
  return { ...record, eligibility, script: { ...(item?.script ?? {}), bound: Boolean(bound),
    verifiedFixed: Boolean(bound && eligibility.state === 'included' && value?.outcome === 'fixed' &&
      value.class === item.script.value.class && item.script.proof.state === 'qualified') } }
}
