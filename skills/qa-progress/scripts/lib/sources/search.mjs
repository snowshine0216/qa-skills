import { searchJqlPages } from '../../../../../lib/jira/client.mjs'
import { digestValue } from '../../../../../lib/q4-workflow/evidence/codec.mjs'
import { readError, readStatusOf } from './read-status.mjs'

// Jira page cursors are opaque and rotate on every request, so they stay out of
// the page digest: identical data gives an identical receipt.
const OPAQUE_CURSOR_KEYS = ['nextPageToken']
const pageData = response => Object.fromEntries(Object.entries(response).filter(([key]) => !OPAQUE_CURSOR_KEYS.includes(key)))

// Traverses every page through the existing Jira adapter. Only page digests
// and counts are retained; raw responses may carry customer names.
const pageReceipt = (response, index) => ({ index, issueCount: response.issues?.length ?? 0,
  responseDigest: digestValue(pageData(response)), terminal: !response.nextPageToken })

// T13-10 (R13.6): a definition may fix its page size; one without it sends the same body as before.
const searchBody = ({ query, fields, pageSize }) => ({ jql: query, fields, ...(pageSize ? { maxResults: pageSize } : {}) })

export async function readSearch(definition, request) {
  let responses = []
  const recordingRequest = async (...args) => {
    const response = await request(...args)
    responses = [...responses, response]
    return response
  }
  const pagesRead = () => responses.map(pageReceipt)
  try {
    const { issues } = await searchJqlPages({}, searchBody(definition), { request: recordingRequest })
    return { status: 'complete', terminalReached: true, issues, pages: pagesRead() }
  } catch (error) {
    return { status: readStatusOf(error), terminalReached: false, error: readError(error), pages: pagesRead(),
      issues: responses.flatMap(response => response.issues ?? []) }
  }
}
