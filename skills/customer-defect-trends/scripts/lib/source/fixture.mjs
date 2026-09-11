import { readFileSync } from 'node:fs'

const commentList = (comments, key) => (comments[key] ?? []).map((item) => (
  typeof item === 'string' ? { body: item } : item
))

function issueTypeName(issue) {
  return issue?.fields?.issuetype?.name ?? ''
}

function isFeatureSearch(jql) {
  return jql.includes('type = Feature')
}

function isChildStorySearch(jql) {
  return jql.includes('parent in') && jql.includes('type IN (Story, Task)')
}

function isChildDefectSearch(jql) {
  // Refresh uses `issuetype = Defect`, which contains the substring `type = Defect`.
  if (isChildStorySearch(jql)) return false
  return (jql.includes('parent in') && jql.includes('type = Defect'))
    || (jql.includes('type = Defect') && !jql.includes('issuetype'))
}

function filterSearchIssues(issues, jql) {
  const query = typeof jql === 'string' ? jql : ''
  if (isFeatureSearch(query)) return issues.filter((issue) => issueTypeName(issue) === 'Feature')
  if (isChildStorySearch(query)) {
    return issues.filter((issue) => {
      const name = issueTypeName(issue)
      return name === 'Story' || name === 'Task'
    })
  }
  if (isChildDefectSearch(query)) return issues.filter((issue) => issueTypeName(issue) === 'Defect')
  return issues
}

export function createFixtureAdapter(fixture) {
  const issues = fixture?.issues ?? []
  const changelogs = fixture?.changelogs ?? {}
  const comments = fixture?.comments ?? {}
  const byKey = Object.fromEntries(issues.map((issue) => [issue.key, issue]))
  const getIssue = async (_config, key) => byKey[key] ?? null
  const getIssueComments = async (_config, key) => ({ comments: commentList(comments, key) })
  const getAllIssueComments = async (_config, key) => commentList(comments, key)
  return {
    searchJqlPages: async (_config, body) => ({
      issues: filterSearchIssues(issues, body?.jql),
      pageCount: 1,
    }),
    getAllIssueChangelog: async (_config, key) => changelogs[key] ?? [],
    getAllIssueComments,
    getIssue,
    getIssueComments,
    request: async (_config, method, path) => {
      if (method !== 'GET') {
        throw new Error(`fixture adapter refuses ${method} ${path}`)
      }
      const match = String(path).match(/\/issue\/([^/?]+)/)
      return match ? getIssue(_config, match[1]) : null
    },
  }
}

export function loadFixtureAdapter(path) {
  return createFixtureAdapter(JSON.parse(readFileSync(path, 'utf8')))
}
