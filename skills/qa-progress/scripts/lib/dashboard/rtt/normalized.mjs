import { verificationInstant } from '../../rtt/verification/event.mjs'

const rawOutcome = value => ({ 'ai-verify-pass':'pass', 'ai-fix-confirmation':'pass',
  'ai-verify-failed':'failed', 'ai-verify-blocked':'blocked' })[value] ?? null
const sameSource = (source, revision) => source.id === revision.sourceId &&
  source.path === revision.sourcePath && source.sha256 === revision.sourceSha256
const unboundGap = { code:'normalized-event-proof-unbound',
  action:'Bind this exact owner/identity/clock to a hash-verified original verification source; keep the raw revision inspectable.' }
const common = (events, read) => {
  const values=events.map(read)
  return values.every(value=>JSON.stringify(value)===JSON.stringify(values[0])) ? values[0] : null
}
function rawRevision(revision) {
  const item=revision.item, outcome=rawOutcome(item.outcome)
  return { observedAt:item.observedAt ?? null, outcome,
    code:item.code ?? (outcome==='pass' ? null : 'unknown'), note:item.note ?? '' }
}
const revisionProof = revision => ({sourceId:revision.sourceId,sha256:revision.sourceSha256,kind:'normalized-raw-revision'})
function unboundRevision(record, originals, revision) {
  return { recordId:record.id,eventId:common(originals,event=>event.eventId),
    identity:common(originals,event=>event.identity),key:record.key,...rawRevision(revision),
    eventTime:null,clock:{original:null,precision:'unknown'},original:null,
    gaps:[unboundGap],acquisitionGaps:[],proofRefs:[revisionProof(revision)] }
}
function normalizedCopy(record, proof, revision) {
  const item=revision.item, at=verificationInstant(item.eventTime)
  const bound=item.id===record.id && proof.recordId===record.id &&
    item.metadata?.provider===proof.identity?.site && String(item.metadata?.issueId)===proof.identity?.issueId &&
    at!=null && at===verificationInstant(proof.clock?.original,proof.clock?.precision) &&
    at===verificationInstant(proof.eventTime) && proof.original?.comments?.status==='complete' &&
    proof.original.comments.terminalReached===true && proof.gaps.every(gap=>gap.code==='current-key-ambiguous')
  return {...proof,...rawRevision(revision),eventTime:bound ? proof.eventTime : null,
    gaps:[...proof.gaps,...(bound ? [] : [unboundGap])],proofRefs:[...proof.proofRefs,revisionProof(revision)]}
}
function referencedProofs(record, originals, sources, revision) {
  const inputs=sources.find(source=>sameSource(source,revision))?.envelope?.inputs ?? []
  const referenced=sources.filter(source=>source.envelope?.type==='rtt-verification-evidence' &&
    inputs.some(input=>input.path===source.path && input.sha256===source.sha256))
  return originals.filter(event=>event.recordId===record.id && event.proofRefs.some(ref=>
    ref.kind==='retained-original' && referenced.some(source=>
      ref.sourceId===source.id && ref.path===source.path && ref.sha256===source.sha256)))
}
export function normalizedOwnerRevisions(record, originals, sources) {
  const recognized=sources.filter(source=>source.envelope?.type==='rtt-verification-evidence' && source.envelope.rttEvidence)
  const revisions=(record.sourceRevisions ?? []).filter(revision=>!recognized.some(source=>sameSource(source,revision)))
  if (!originals.length) return []
  return revisions.flatMap(revision=>{
    const proofs=referencedProofs(record,originals,sources,revision)
    return proofs.length ? proofs.map(proof=>normalizedCopy(record,proof,revision)) : [unboundRevision(record,originals,revision)]
  })
}
