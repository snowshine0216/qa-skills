import { candidatePackage } from './package.mjs'
import { acquireCandidates } from '../../rca-candidates/acquire.mjs'
import { candidateRequest } from '../../rca-candidates/request.mjs'
import { verifiedJson } from '../../rca-candidates/storage.mjs'
import { shiftCalendarDate } from '../calendar/dates.mjs'
import { readCalendarEvidence } from '../record-store.mjs'
import { sourceReceipt } from '../sync/local.mjs'
import { digest } from '../sync/contract.mjs'
import { admitSources } from '../index.mjs'
import { assertCapturedRca } from './capability.mjs'
import { requestSummary, timedJiraRequest } from '../sync/request-log.mjs'

function comparablePrior(dbPath, input, captured) {
  const fingerprint = candidateRequest(input).definition.queryFingerprint
  const sources = readCalendarEvidence({ dbPath }).sources.filter(source => source.envelope.rcaEvidence?.queryFingerprint === fingerprint && source.rcaAcquisition?.fingerprint === captured.fingerprint)
  if (!sources.length || sources.some(source => !Number.isFinite(Date.parse(source.envelope.updatedAt)))) return null
  const ordered = [...sources].sort((a, b) => Date.parse(b.envelope.updatedAt) - Date.parse(a.envelope.updatedAt))
  if (ordered[1] && Date.parse(ordered[0].envelope.updatedAt) === Date.parse(ordered[1].envelope.updatedAt)) return null
  return ordered[0].envelope.rcaEvidence.snapshot
}
export function captureRcaPrior(dbPath, captured, request) {
  if (captured.adapter !== 'jira-rca-candidates/v1') return captured
  const input = { captureId: 'scope', from: request.syncStart, until: shiftCalendarDate(request.syncEnd, 1) }
  return { ...captured, priorSnapshot: comparablePrior(dbPath, input, captured) }
}
export async function readRcaSource({ root, dbPath, captured, request, rca, clock }) {
  assertCapturedRca(captured, rca)
  const input = { captureId: `sync-${digest([request.requestHash, captured.fingerprint]).slice(0, 40)}`,
    from: request.syncStart, until: shiftCalendarDate(request.syncEnd, 1) }
  const prior = captured.retryOf?.snapshot ?? captured.priorSnapshot ?? null
  const timed = timedJiraRequest(rca.mode === 'live' ? rca.request : null)
  const result = await acquireCandidates({ ...input, ...(prior ? { priorSnapshot: prior } : {}) },
    { fixtureRoot: root, ...(rca.mode === 'replay' ? { sourcePackage: candidatePackage(root, rca.package) } : {}) },
    { clock: rca.mode === 'replay' && rca.observedAt ? () => rca.observedAt : clock,
      ...(rca.mode === 'live' ? { request: timed.request } : {}), intake: async () => ({ status: 'pending' }) })
  const manifest = verifiedJson(root, result.manifest)
  const admitted = await admitSources(root, [manifest.sources.at(-1)])
  if (admitted.rejected.length) throw new Error(admitted.rejected[0].code)
  const source = admitted.accepted[0]
  return { source, partial: result.captureStatus !== 'complete', receipt: { ...sourceReceipt(source, request.window),
    adapter: rca.mode === 'replay' ? 'RCA candidate package replay (read-only)' : 'RCA candidates (read-only Jira)',
    acquisitionMode: rca.mode, captureId: input.captureId, priorSnapshot: prior,
    requestLog: timed.log(), requestSummary: requestSummary(timed.log()),
    captureStatus: result.captureStatus, snapshot: result.snapshot, retryOfCaptureId: captured.retryOf?.captureId ?? null, compatibility: 'pending', manifest: result.manifest, intakeReceipt: result.intakeReceipt,
    ...(result.captureStatus !== 'complete' ? { reason: 'RCA_SELECTOR_INCOMPLETE' } : {}),
    action: 'Candidate membership is not stage activity. Compatibility index publication remains pending independently of this durable save.' } }
}
