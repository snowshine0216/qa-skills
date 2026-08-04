const DISPOSITIONS = new Set(['staged', 'approved', 'rejected', 'not-eligible', 'needs-review'])
export const NAVIGATION_IDS = Object.freeze(['inventory', 'sync', 'evaluation', 'retrieval', 'activity'])

export const createInitialState = theme => ({
  view: 'inventory', theme, modalStack: [], artifactSearch: '', releaseSearch: '', releaseFilter: 'all',
  preview: null, hierarchyLabelMode: 'expanded', page: null, evalRun: null, evalCase: null,
  evaluationSuite: 'all', evaluationJobs: [], evaluationJob: null, retrieval: null,
  retrievalRun: '', retrievalCase: 'P0-document-object', sync: null, syncRuns: [], selectedSync: null,
  bundles: [], selectedBundle: null, reviewReason: '', glossary: { entries: [] },
  glossaryDraft: { action: 'insert', abbreviation: '', expansion: '', reason: '' },
  glossaryPreview: null, journey: [], journeyFilters: { type: '', run: '', artifact: '' },
  message: '', error: '',
})

export const openModal = (state, modal) => ({ ...state, modalStack: [...(state.modalStack ?? []), { ...modal }] })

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
  return {
    ...state,
    artifactKinds: countBy(artifacts, artifact => artifact.kind),
    filteredArtifacts: artifacts.filter(item => includesQuery([item.artifact_id, item.kind, item.status], artifactQuery)).slice(0, 80),
    evalCases: state.evalRun?.result.suites.flatMap(suite => suite.cases ?? []) ?? [],
    filteredPages,
    releaseFilterCounts,
    page,
    preview: selectionChanged ? null : state.preview ?? null,
  }
}
