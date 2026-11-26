// Which pipeline a Jenkins view belongs to (SPEC D6). Pure and browser-safe (dims.mjs is loaded by the UI too).
// The five known views are fixed here; profile views (pipelineViewsIo.mjs) are passed in as a Map and never
// remap a known one (the legacy `afternoon` profile lists views that now have their own pipeline).
const KNOWN_VIEWS = Object.freeze({
  CustomAppWebTest: 'customapp', Grid: 'grid', LibraryHome: 'libraryhome', ReportEditor: 'reporteditor', SubscriptionWebTest: 'subscription',
})

export const KNOWN_PIPELINES = Object.freeze(Object.values(KNOWN_VIEWS).toSorted())

/** extra: Map view → pipeline id from the profile files; known views win. */
export const viewPipelines = (extra = new Map()) => new Map([...extra, ...Object.entries(KNOWN_VIEWS)])

const KNOWN_MAP = viewPipelines()

export const pipelineOfView = (view, map = KNOWN_MAP) => (typeof view === 'string' ? map.get(view) ?? null : null)

/** Rows with a view but no facts.pipeline gain one from the map (a new row, the input is untouched). */
export const withViewPipelines = (rows, map) => rows.map((row) => {
  if (row.facts?.pipeline || !row.view || pipelineOfView(row.view) !== null) return row
  const pipeline = pipelineOfView(row.view, map)
  return pipeline ? { ...row, facts: { ...row.facts, pipeline } } : row
})
