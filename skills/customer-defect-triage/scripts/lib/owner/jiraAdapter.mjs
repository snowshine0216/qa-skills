import {
  getAllIssueChangelog,
  getAllIssueComments,
  getJiraFields,
  searchJqlPages,
} from '../../../../../lib/jira/client.mjs'
import { fetchCompleteIssues } from '../jira-source.mjs'
import { requireExactSourceScope } from '../source-scope.mjs'

const WRITE_ERROR = 'Read-only Jira adapter refuses writes'

const isReadPath = (method, path) => method === 'GET'
  || (method === 'POST' && path === '/rest/api/3/search/jql')

const refuseWrite = (method, path) => {
  if (!isReadPath(method, path)) throw new Error(WRITE_ERROR)
}

const boundReads = (request) => ({
  getJiraFields: (config) => getJiraFields(config, { request }),
  searchJqlPages: (config, body) => searchJqlPages(config, body, { request }),
  getIssue: (config, issueKey) => request(config, 'GET', `/rest/api/3/issue/${issueKey}`),
  getAllIssueComments: (config, issueKey) => getAllIssueComments(config, issueKey, { request }),
  getAllIssueChangelog: (config, issueKey) => getAllIssueChangelog(config, issueKey, { request }),
})

export const createReadOnlyJiraAdapter = (deps = {}) => {
  const request = async (config, method, path, body) => {
    refuseWrite(method, path)
    return deps.request(config, method, path, body)
  }
  return {
    request,
    fetchCompleteIssues: async (jiraConfig, sourceConfig, options) => {
      requireExactSourceScope(sourceConfig?.projects)
      return fetchCompleteIssues(jiraConfig, sourceConfig, options, boundReads(request))
    },
    addComment: async () => {
      throw new Error(WRITE_ERROR)
    },
    updateIssue: async () => {
      throw new Error(WRITE_ERROR)
    },
  }
}
