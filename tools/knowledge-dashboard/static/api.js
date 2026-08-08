const responseBody = async response => {
  try { return await response.json() } catch (error) { if (response.ok) throw error; return {} }
}
const responseError = (body, status) => typeof body?.error === 'string'
  ? body.error
  : body?.error?.message ?? `Request failed: ${status}`

const responseCode = body => body?.code ?? (typeof body?.error === 'object' ? body.error?.code : undefined)

const request = async (path, options = {}) => {
  const response = await fetch(path, options)
  const body = await responseBody(response)
  if (!response.ok) throw Object.assign(new Error(responseError(body, response.status)), { code: responseCode(body) })
  return body
}

const post = (path, body) => request(path, {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body),
})

export const api = {
  summary: () => request('/api/summary'),
  releases: () => request('/api/releases'),
  artifacts: () => request('/api/artifacts'),
  preview: id => request(`/api/artifacts/${encodeURIComponent(id)}/preview`),
  artifactReview: id => request(`/api/artifacts/${encodeURIComponent(id)}/reviews`),
  reviewArtifact: (id, body) => post(`/api/artifacts/${encodeURIComponent(id)}/reviews`, body),
  promoteArtifact: (id, body) => post(`/api/artifacts/${encodeURIComponent(id)}/promotions`, body),
  reference: (id, offset = 0, length) => request(`/api/references/${encodeURIComponent(id)}?offset=${offset}${length === undefined ? '' : `&length=${length}`}`),
  goldenPlans: () => request('/api/golden-plans'),
  goldenPlan: id => request(`/api/golden-plans/${encodeURIComponent(id)}`),
  evalRuns: () => request('/api/eval-runs'),
  evaluationSuites: () => request('/api/evaluation-suites'),
  evaluationCase: (id, options = {}) => request(`/api/evaluation-cases/${encodeURIComponent(id)}`, options),
  evaluationDrafts: (options = {}) => request('/api/evaluation-drafts', options),
  evaluationDraft: (id, options = {}) => request(`/api/evaluation-drafts/${encodeURIComponent(id)}`, options),
  saveEvaluationDraft: body => post('/api/evaluation-drafts', body),
  evaluationReplays: (options = {}) => request('/api/evaluation-replays', options),
  evaluationReplay: (id, options = {}) => request(`/api/evaluation-replays/${encodeURIComponent(id)}`, options),
  replayEvaluation: body => post('/api/evaluation-replays', body),
  evaluationPromotions: (options = {}) => request('/api/evaluation-promotions', options),
  evaluationPromotion: id => request(`/api/evaluation-promotions/${encodeURIComponent(id)}`),
  promoteEvaluationDraft: (id, body) => post(`/api/evaluation-drafts/${encodeURIComponent(id)}/promotions`, body),
  decideEvaluationPromotion: (id, body) => post(`/api/evaluation-promotions/${encodeURIComponent(id)}/decisions`, body),
  evaluationJobs: () => request('/api/evaluation-jobs'),
  evaluationJob: id => request(`/api/evaluation-jobs/${encodeURIComponent(id)}`),
  startEvaluation: suite => post('/api/evaluation-jobs', { suite }),
  evalRun: id => request(`/api/eval-runs/${encodeURIComponent(id)}`),
  evalCase: (run, id) => request(`/api/eval-runs/${encodeURIComponent(run)}/cases/${encodeURIComponent(id)}`),
  evalArtifact: (run, kind) => request(`/api/eval-runs/${encodeURIComponent(run)}/artifacts/${encodeURIComponent(kind)}`),
  feedback: () => request('/api/feedback'),
  syncRuns: () => request('/api/sync-runs'),
  syncScan: () => request('/api/sync-scan'),
  syncRun: id => request(`/api/sync-runs/${encodeURIComponent(id)}`),
  startSync: scope => post('/api/sync-runs', scope === 'all-releases'
    ? { scope: 'all-releases' }
    : { scope: 'release', release: scope }),
  resumeSync: id => post(`/api/sync-runs/${encodeURIComponent(id)}/resume`, {}),
  retrySync: id => post(`/api/sync-runs/${encodeURIComponent(id)}/retry-failed`, {}),
  retrieve: body => post('/api/retrieval-lab', body),
  retrievalFeedback: body => body === undefined ? request('/api/retrieval-feedback') : post('/api/retrieval-feedback', body),
  artifactFeedback: body => post('/api/feedback', body),
  reviewCenter: () => request('/api/review-center'),
  reviewCenterFeedback: filters => request(`/api/review-center/feedback${filters ? `?${new URLSearchParams(filters)}` : ''}`),
  reviewCenterDecisions: filters => request(`/api/review-center/decisions${filters ? `?${new URLSearchParams(filters)}` : ''}`),
  reviewBundles: () => request('/api/review-bundles'),
  reviewBundle: id => request(`/api/review-bundles/${encodeURIComponent(id)}`),
  decideBundle: (id, body) => post(`/api/review-bundles/${encodeURIComponent(id)}/decisions`, body),
  glossary: () => request('/api/glossary'),
  previewGlossary: body => post('/api/glossary/preview', body),
  mutateGlossary: body => post('/api/glossary/mutations', body),
  journey: () => request('/api/journey'),
}
