import { searchJqlPages } from '../../../../../lib/jira/client.mjs'
import { digestValue } from '../../../../../lib/q4-workflow/evidence/codec.mjs'
import { readError, readStatusOf } from './read-status.mjs'

// Traverses every page through the existing Jira adapter. Only page digests
// and counts are retained; raw responses may carry customer names.
const pageReceipt = (response, index) => ({ index, issueCount: response.issues?.length ?? 0,
  responseDigest: digestValue(response), terminal: !response.nextPageToken })

export async function readSearch(definition, request) {
  let responses = []
  const recordingRequest = async (...args) => {
    const response = await request(...args)
    responses = [...responses, response]
    return response
  }
  const pagesRead = () => responses.map(pageReceipt)
  try {
    const { issues } = await searchJqlPages({}, { jql: definition.query, fields: definition.fields },
      { request: recordingRequest })
    return { status: 'complete', terminalReached: true, issues, pages: pagesRead() }
  } catch (error) {
    return { status: readStatusOf(error), terminalReached: false, error: readError(error), pages: pagesRead(),
      issues: responses.flatMap(response => response.issues ?? []) }
  }
}
