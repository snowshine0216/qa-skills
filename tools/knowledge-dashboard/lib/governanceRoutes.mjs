import { buildReviewCenter } from './viewModels.mjs'

const exactKeys = (value, keys) => Object.keys(value).every(key => keys.includes(key))
const glossaryKeys = ['action', 'abbreviation', 'expansion', 'reviewer', 'reason', 'expected_digest']
const response = (status, body) => ({ status, body })
const decisionName = event => ({
  'review.approved': 'approved', 'review.rejected': 'rejected',
  'review.feedback': 'feedback', 'review.stale': 'stale',
})[event?.type] ?? 'not-reviewed'
const reviewedBundles = async context => {
  const [bundles, decisions] = await Promise.all([context.bundles.list(), context.decisions.list()])
  return bundles.map(bundle => {
    const decision = decisions.filter(event => event.artifact_id === bundle.bundle_id).at(-1)
    return { ...bundle, decision_state: decisionName(decision), application_state: decision?.application_state ?? bundle.application_state }
  })
}
const reviewCenterFilters = (url, view) => {
  const common = ['artifact_id', 'status', 'current', 'kind', 'source', 'query', 'from', 'to']
  const allowed = new Set(view === 'feedback' ? [...common, 'author', 'feedback_type'] : view === 'decisions' ? [...common, 'actor', 'action'] : [...common, 'actor', 'text'])
  if ([...url.searchParams.keys()].some(key => !allowed.has(key))) throw new Error('Review Center contains unknown filters')
  return Object.fromEntries(url.searchParams)
}

export async function governanceGetRoute({ request, url, parts, context }) {
  if (request.method !== 'GET') return null
  if (url.pathname.startsWith('/api/review-center')) {
    const reader = await context.reviewCenter()
    if (url.pathname === '/api/review-center') return response(200, buildReviewCenter({ reader, roots: context.roots, filters: reviewCenterFilters(url, 'queue') }))
    if (url.pathname === '/api/review-center/feedback') return response(200, { feedback: reader.readFeedback(reviewCenterFilters(url, 'feedback')) })
    if (url.pathname === '/api/review-center/decisions') return response(200, { decisions: reader.readDecisions(reviewCenterFilters(url, 'decisions')) })
  }
  if (url.pathname === '/api/review-bundles') return response(200, { bundles: await reviewedBundles(context) })
  if (url.pathname === '/api/review-decisions') return response(200, { events: await context.decisions.list() })
  if (parts[1] === 'review-bundles' && parts.length === 3) return response(200, await context.bundles.get(parts[2]))
  if (parts[1] === 'artifacts' && parts[3] === 'reviews' && parts.length === 4) return response(200, await context.transitions.artifactState(parts[2]))
  if (url.pathname === '/api/glossary') return response(200, await context.glossary.read())
  if (url.pathname === '/api/journey') {
    const allowed = new Set(['run_id', 'artifact_id', 'type'])
    if ([...url.searchParams.keys()].some(key => !allowed.has(key))) throw new Error('Journey contains unknown filters')
    return response(200, { events: await context.journal.read(Object.fromEntries(url.searchParams)) })
  }
  return null
}

export async function governanceMutationRoute({ request, url, parts, body, context }) {
  if (request.method !== 'POST') return null
  if (parts[1] === 'review-bundles' && parts[3] === 'decisions') {
    if (!exactKeys(body, ['decision', 'reviewer', 'reason', 'expected_digest'])) throw new Error('Review decision contains unknown fields')
    return response(201, await context.decisions.decide(parts[2], body))
  }
  if (parts[1] === 'artifacts' && parts[3] === 'reviews') {
    const legacy = exactKeys(body, ['action', 'reviewer', 'reason', 'expected_digest'])
    if (!legacy && !exactKeys(body, ['action', 'actor', 'comment', 'expected_digest', 'expected_status', 'expected_version', 'request_id'])) throw new Error('Artifact review contains unknown fields')
    if (legacy) {
      if (!body.reason?.trim()) throw new Error('Review comment is required')
      const state = await context.transitions.artifactState(parts[2])
      return response(201, await context.transitions.transition(parts[2], {
        action: body.action, actor: body.reviewer, comment: body.reason, expected_digest: body.expected_digest,
        expected_status: state.review.status, expected_version: state.artifact.version,
        request_id: `legacy:${body.reviewer}:${body.action}:${body.expected_digest}:${body.reason.trim()}`,
      }))
    }
    return response(201, await context.transitions.transition(parts[2], body))
  }
  if (parts[1] === 'artifacts' && parts[3] === 'promotions') {
    if (!exactKeys(body, ['actor', 'comment', 'expected_digest', 'expected_version', 'request_id'])) throw new Error('Draft promotion contains unknown fields')
    return response(201, await context.promotions.promote(parts[2], body))
  }
  if (['/api/glossary/preview', '/api/glossary/mutations'].includes(url.pathname)) {
    if (!exactKeys(body, glossaryKeys)) throw new Error('Glossary mutation contains unknown fields')
    const result = url.pathname.endsWith('/preview') ? await context.glossary.preview(body) : await context.glossary.mutate(body)
    return response(url.pathname.endsWith('/preview') ? 200 : 201, result)
  }
  return null
}
