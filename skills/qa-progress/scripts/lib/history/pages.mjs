import { join } from 'node:path'
import { digestValue } from '../../../../../lib/q4-workflow/evidence/codec.mjs'
import { normalizeRead } from '../daily/normalize.mjs'
import { observationOf } from './facts.mjs'
import { immutable } from './storage.mjs'
const withoutCursor = response => Object.fromEntries(Object.entries(response).filter(([key]) => key !== 'nextPageToken'))
export function recordingReaders({ root, directory, definition, readers = {}, window, clock }) {
  let evidence = [], retentionError = null
  const retain = (transport, response, observations = []) => {
    try { return retainPage(transport, response, observations) }
    catch (error) { retentionError ??= error; throw error }
  }
  const retainPage = (transport, response, observations) => {
    const observedAt = clock()
    const path = `${directory}/page-${evidence.length + 1}.json`
    const hash = immutable(join(root, path), { transport, observedAt, responseDigest: digestValue(withoutCursor(response)),
      observations: observations.map(member => observationOf(member, definition, observedAt)) })
    evidence = [...evidence, { path, hash }]
    return response
  }
  const jira = readers.jira && (async (...args) => {
    const response = await readers.jira(...args)
    const projected = normalizeRead({ definition, search: { status: 'complete', issues: response.issues ?? [], pages: [] }, histories: [], window })
    return retain('jira', response, projected.observed)
  })
  const github = readers.github && Object.assign(async args => retain('github-search', await readers.github(args)), {
    pullDetail: readers.github.pullDetail && (async number => {
      const response = await readers.github.pullDetail(number)
      return retain('github-pull-detail', response)
    }),
  })
  const qaPlans = readers.qaPlans && (async bounds => {
    const response = await readers.qaPlans(bounds)
    return retain('qa-plans', response, response.runs.map(member => ({ ...member, kind: 'qa-plans', time: member.startedAt })))
  })
  return { readers: { ...readers, jira, github, qaPlans }, evidence: () => evidence,
    assertHealthy: () => { if (retentionError) throw retentionError } }
}
