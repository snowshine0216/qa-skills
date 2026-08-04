const DISPOSITIONS = new Set(['staged', 'approved', 'rejected', 'not-eligible', 'needs-review'])

const pageSearchValues = page => [
  page.feature_key,
  page.featureKey,
  page.title,
  page.source_url,
  page.sourceUrl,
  page.status,
  page.error,
  page.page_id,
  page.classification,
  page.xmind_status,
  page.knowledge_disposition,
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
