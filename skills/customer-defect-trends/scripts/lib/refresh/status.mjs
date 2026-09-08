const TERMINAL_ASSESSMENT_SUCCESS = new Set(['complete', 'success'])

export function isFullRefreshComplete(manifest) {
  if (!manifest || typeof manifest !== 'object') return false
  return manifest.refreshStatus === 'published'
    && manifest.assessmentIntegrated === true
    && TERMINAL_ASSESSMENT_SUCCESS.has(manifest.assessmentStatus)
}

export function refreshOutcome({
  records,
  snapshotId,
  refreshStatus,
  assessmentStatus,
  assessmentIntegrated,
  fullRefreshComplete,
  current,
  assessments = [],
  decisions = {},
}) {
  return {
    written: records.length,
    records,
    snapshotId,
    refreshStatus,
    assessmentStatus,
    assessmentIntegrated,
    fullRefreshComplete,
    current,
    assessments,
    decisions,
  }
}

export function awaitingRefreshOutcome({ records, snapshotId, current }) {
  return refreshOutcome({
    records,
    snapshotId,
    refreshStatus: 'awaiting_assessment',
    assessmentStatus: 'pending',
    assessmentIntegrated: false,
    fullRefreshComplete: false,
    current,
  })
}

export function completeRefreshOutcome({
  records, snapshotId, current, assessments, decisions,
}) {
  return refreshOutcome({
    records,
    snapshotId,
    refreshStatus: 'published',
    assessmentStatus: 'complete',
    assessmentIntegrated: true,
    fullRefreshComplete: true,
    current,
    assessments,
    decisions,
  })
}

export function completePublicationFields({ snapshotId, digest, reviewRevision, publishedAt }) {
  return {
    snapshotId,
    digest,
    reviewRevision,
    publishedAt,
    refreshStatus: 'published',
    assessmentStatus: 'complete',
    assessmentIntegrated: true,
    fullRefreshComplete: true,
  }
}
