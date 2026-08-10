import { countInventoryStatuses } from './inventoryStatusPresentation.js'

const DISPOSITIONS = new Set(['staged', 'approved', 'rejected', 'not-eligible', 'needs-review'])
export const NAVIGATION_IDS = Object.freeze(['inventory', 'review-center', 'sync', 'evaluation', 'golden', 'retrieval', 'glossary', 'activity'])
const artifactFileName = item => {
  const value = item?.file_name ?? [item?.source_path, item?.path, item?.title, item?.artifact_id]
    .find(candidate => candidate != null && String(candidate).trim() !== '')
  return String(value ?? '').replace(/\/+$/, '').split('/').at(-1)
}

export const routeFromHash = hash => {
  const value = String(hash ?? '')
  if (!value.startsWith('#/')) return null
  const routeFragment = value.slice(2)
  const match = routeFragment.match(/^([^/?#]+)(?:\?[^#]*)?$/)
  if (!match) return routeFragment || 'unknown'
  try { return decodeURIComponent(match[1]) } catch { return match[1] }
}

export const createInitialState = theme => ({
  view: 'inventory', theme, modalStack: [], artifactSearch: '', releaseSearch: '', releaseFilter: 'all',
  inventory: { query: '', status: 'all', type: 'all', sort: 'recent', includeSystem: false, selectedArtifactId: null },
  preview: null, previewFeedbackSession: null, hierarchyLabelMode: 'expanded', page: null, evalRun: null, evalCase: null,
  evaluationSuite: 'all', evaluationJobs: [], evaluationJob: null, retrieval: null, retrievalQuery: '', retrievalLimit: 5,
  retrievalFeedback: [], retrievalFeedbackDiagnostics: [], retrievalFeedbackFilter: 'current-query', expandedRetrievalFeedback: [],
  evaluationCatalog: { suites: [], cases: [] }, evaluationDrafts: [], evaluationReplays: [], evaluationPromotions: [],
  goldenCatalog: { cases: [], skips: [], comparison: { state: 'unavailable' } },
  retrievalRun: '', retrievalCase: 'P0-document-object', sync: null, syncRuns: [], selectedSync: null,
  syncScope: 'all-releases', syncHistoryScope: 'all',
  bundles: [], selectedBundle: null, reviewReason: '', glossary: { entries: [] },
  glossaryDraft: { action: 'insert', abbreviation: '', expansion: '', reason: '' },
  glossaryPreview: null, journey: [], journeyFilters: { type: '', run: '', artifact: '' },
  activityType: '', activityQuery: '',
  reviewCenter: { queue: [], feedback: [], decisions: [], counts: {}, attention_count: 0 },
  reviewCenterView: { tab: 'queue', filters: { status: 'all', kind: 'all', current: 'all' }, inlineByKey: {}, transientVisibleArtifactIds: [] },
  message: '', error: '', errorSource: '',
})

export const openModal = (state, modal) => ({ ...state, modalStack: [...(state.modalStack ?? []), { ...modal }] })

export const artifactModal = ({ artifact, feedbackSession, triggerId, scrollY }) => Object.freeze({
  id: 'artifact', artifact, tab: 'content', feedbackSession,
  inlineReview: { preview: { phase: 'ready', value: artifact }, rationale: '' },
  triggerId, scrollY,
})

export const freezeSubmissionAttempt = ({ action, rationale, snapshot, requestId }) => Object.freeze({
  action,
  requestId,
  binding: Object.freeze({
    artifactId: snapshot.artifact_id,
    digest: snapshot.digest,
    status: snapshot.review.status,
    version: snapshot.version,
  }),
  payload: Object.freeze(action === 'promote'
    ? {
        actor: 'local-operator', comment: rationale.trim(), expected_digest: snapshot.digest,
        expected_version: snapshot.version, request_id: requestId,
      }
    : {
        action, actor: 'local-operator', comment: rationale.trim(), expected_digest: snapshot.digest,
        expected_status: snapshot.review.status, expected_version: snapshot.version, request_id: requestId,
      }),
})

export const closeTopModal = state => ({ ...state, modalStack: (state.modalStack ?? []).slice(0, -1) })

export const isInventorySearchShortcut = event => (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k'

const pageSearchValues = page => [
  page.feature_key,
  page.title,
  page.page_id,
  page.classification,
  page.knowledge_disposition,
  page.xmind_status,
  page.golden_status,
  ...(page.generated_artifacts ?? []).map(artifact => artifact.artifact_id),
]

const normalizeSearchText = value => String(value ?? '').trim().toLowerCase().replace(/\s+/g, ' ')

const includesQuery = (values, query) => values
  .map(normalizeSearchText)
  .filter(Boolean)
  .join(' ')
  .includes(normalizeSearchText(query))

const countBy = (rows, key) => Object.fromEntries(Object.entries(Object.groupBy(rows, key)).map(([name, values]) => [name, values.length]))

export const needsAttention = page => page.xmind_status === 'blocked'
  || ['staged', 'needs-review'].includes(page.knowledge_disposition)
  || !DISPOSITIONS.has(page.knowledge_disposition)
  || page.golden_status === 'candidate'

export const filterReleasePages = (pages, query, filter) => {
  const normalizedQuery = normalizeSearchText(query)
  const matchesFilter = page => filter === 'attention' ? needsAttention(page) : filter === 'resolved' ? !needsAttention(page) : true
  return pages.filter(page => matchesFilter(page) && (!normalizedQuery || includesQuery(pageSearchValues(page), normalizedQuery)))
}

export const selectVisiblePage = (pages, selected) => pages.find(page => page.page_id === selected?.page_id) ?? pages[0] ?? null

export const deriveViewState = state => {
  const artifacts = state.artifacts ?? []
  const pages = state.release?.pages ?? []
  const artifactQuery = String(state.artifactSearch ?? '').trim().toLowerCase()
  const filteredPages = filterReleasePages(pages, state.releaseSearch, state.releaseFilter)
  const page = selectVisiblePage(filteredPages, state.page)
  const selectionChanged = page?.page_id !== state.page?.page_id
  const releaseFilterCounts = Object.fromEntries(['all', 'attention', 'resolved'].map(filter => [filter, filterReleasePages(pages, '', filter).length]))
  const inventoryQuery = normalizeSearchText(state.inventory?.query)
  const inventoryMatches = artifacts.filter(item => (
    (state.inventory?.includeSystem || item.category !== 'system')
    && (state.inventory?.status === 'all' || item.status === state.inventory?.status)
    && (state.inventory?.type === 'all' || item.category === state.inventory?.type)
    && (!inventoryQuery || includesQuery([artifactFileName(item), item.title, item.source, item.artifact_id, item.source_path, item.path, ...(item.tags ?? [])], inventoryQuery))
  ))
  const compareFileName = (left, right) => artifactFileName(left).localeCompare(artifactFileName(right))
    || String(left.artifact_id ?? '').localeCompare(String(right.artifact_id ?? ''))
  const sortedOperators = inventoryMatches.filter(item => item.category !== 'system').toSorted((left, right) => state.inventory?.sort === 'title'
    ? compareFileName(left, right)
    : state.inventory?.sort === 'status' ? left.status.localeCompare(right.status) || compareFileName(left, right) : String(right.updated_at ?? '').localeCompare(String(left.updated_at ?? '')))
  const sortedSystems = inventoryMatches.filter(item => item.category === 'system').toSorted(compareFileName)
  const visibleInventory = [...sortedSystems, ...sortedOperators]
  const selectedArtifactId = visibleInventory.some(item => item.artifact_id === state.inventory?.selectedArtifactId) ? state.inventory.selectedArtifactId : null
  return {
    ...state,
    artifactKinds: countBy(artifacts, artifact => artifact.kind),
    filteredArtifacts: artifacts.filter(item => includesQuery([item.artifact_id, item.kind, item.status], artifactQuery)).slice(0, 80),
    evalCases: state.evalRun?.result.suites.flatMap(suite => suite.cases ?? []) ?? [],
    filteredPages,
    releaseFilterCounts,
    page,
    preview: selectionChanged ? null : state.preview ?? null,
    visibleInventory,
    inventory: { ...state.inventory, selectedArtifactId },
    inventoryCounts: {
      operator: artifacts.filter(item => item.category !== 'system').length,
      system: artifacts.filter(item => item.category === 'system').length,
      statuses: countInventoryStatuses(artifacts),
    },
  }
}
