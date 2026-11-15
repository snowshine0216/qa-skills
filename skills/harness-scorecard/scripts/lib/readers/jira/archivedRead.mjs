// I/O: seen keys missing from the AI-label search → observations; after a COMPLETE search each
// missing key is fetched by key, and a not-found key's project is checked for readability.
import { mapLimit } from './client.mjs'
import { ARCHIVE_FETCH_FIELDS, archivedRow, classifyFetch, isArchived, missingSeenKeys, searchObservation } from './archived.mjs'
import { projectJql } from './query.mjs'

const CONCURRENCY = 4
const projectOf = (key) => key.split('-')[0]

const isReadable = async (invoke, project) => {
  const jql = projectJql(project)
  if (!jql) return false
  const result = await invoke(['search', jql, 'status', '1'])
  return result.ok && Array.isArray(result.body?.issues) && result.body.issues.length > 0
}

const readableProjects = async (invoke, fetches) => {
  const projects = [...new Set(fetches.filter((f) => f.fetch.code === 'NOT_FOUND').map((f) => projectOf(f.key)))]
  const readable = await mapLimit(projects, CONCURRENCY, (p) => isReadable(invoke, p))
  return new Map(projects.map((p, i) => [p, readable[i]]))
}

export const detectArchived = async (invoke, { seenKeys, listedKeys, searchStatus, readAt }) => {
  const missing = seenKeys.filter((key) => !listedKeys.has(key))
  const missObservations = missing.map((key) => ({ key, observation: searchObservation(searchStatus) }))
  const candidates = missingSeenKeys(seenKeys, listedKeys, searchStatus)
  const fetches = await mapLimit(candidates, CONCURRENCY, async (key) => ({ key, fetch: await invoke(['issue', key, ARCHIVE_FETCH_FIELDS]) }))
  const readable = await readableProjects(invoke, fetches)
  const fetched = fetches.map(({ key, fetch }) => ({ key, fetch, observation: classifyFetch(fetch, readable.get(projectOf(key)) ?? false) }))
  const archived = fetched.filter((f) => isArchived(f.observation))
  return {
    observations: [...missObservations, ...fetched.filter((f) => f.observation).map(({ key, observation }) => ({ key, observation }))],
    rows: archived.map(({ key, observation }) => archivedRow(key, observation, readAt)),
    notes: archived.map(({ key, observation }) => ({ key, result: observation.result, projectReadable: observation.projectReadable ?? null })),
    fetchedNotes: fetched.map(({ key, observation, fetch }) => ({ key, result: observation?.result ?? null, error: fetch.ok ? null : fetch.code })),
    warnings: fetched.filter((f) => !f.observation).map(({ key, fetch }) => ({ code: 'ARCHIVE_FETCH_FAILED', key, error: fetch.code })),
  }
}
