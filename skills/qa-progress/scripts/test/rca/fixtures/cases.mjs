// Synthetic customer resolution cases for short-RCA dispatch (AC26–AC30).
export const NOW = '2026-10-15T14:00:00+08:00'
export const ACTOR = 'qa-progress-rca'

const base = (issueKey, extras = {}) => ({
  now: NOW, actor: ACTOR, issueKey, issueId: issueKey.replace(/\D/g, ''), episodeId: `${issueKey}:episode-1`,
  path: 'workaround', ...extras })

export const firstCapture = base('BCIN-101', { path: 'unresolved', membership: 'member', reason: 'created-in-period' })

export const proposedWorkaround = base('BCIN-102', {
  workaround: { description: 'Clear cache then retry', effective: null, verified: false,
    target: null, configuration: null, scope: null, limitations: null,
    residualRisk: { state: 'unknown', reason: 'Not verified' } },
  verification: null })

export const verifiedWorkaround = base('BCIN-103', {
  workaround: { description: 'Use alternate filter', effective: true, verified: true,
    target: { artifact: 'lib-build', environment: 'qa', configuration: 'cfg' },
    configuration: 'cfg', scope: 'affected Library Home case only',
    limitations: 'Does not cover export path', residualRisk: { state: 'known', value: 'Export still fails' } },
  verification: { workId: 'work-wa-103', revisionId: 'rev-1', digest: 'a'.repeat(64),
    saveStatus: 'saved', readback: true },
  cause: { state: 'unknown', text: null },
  synthesis: {
    symptom: 'Library Home grid leaks prior object', impact: 'One customer blocked',
    scope: 'affected Library Home case only', cause: 'provisional/unknown — missing service log',
    workaroundOrFix: 'Use alternate filter', verificationState: 'workaround verified effective',
    residualRisk: 'Export still fails', nextAction: 'Await product fix',
    lesson: 'Grid cleanup between tests', sourceLinks: ['work-wa-103'] } })

export const saveFailed = { ...verifiedWorkaround, issueKey: 'BCIN-104', issueId: '104', episodeId: 'BCIN-104:episode-1',
  verification: { workId: 'work-wa-104', revisionId: null, digest: null, saveStatus: 'failed', readback: false,
    pendingExport: { retryKey: 'verify:BCIN-104', event: { kind: 'workaround-verification' } } } }

export const uncertainSave = { ...verifiedWorkaround, issueKey: 'BCIN-105', issueId: '105', episodeId: 'BCIN-105:episode-1',
  verification: { workId: 'work-wa-105', revisionId: 'rev-u', digest: 'b'.repeat(64), saveStatus: 'uncertain', readback: false } }
