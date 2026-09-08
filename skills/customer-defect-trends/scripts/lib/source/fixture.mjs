import { readFileSync } from 'node:fs'

const commentList = (comments, key) => (comments[key] ?? []).map((item) => (
  typeof item === 'string' ? { body: item } : item
))

export function createFixtureAdapter(fixture) {
  const issues = fixture?.issues ?? []
  const changelogs = fixture?.changelogs ?? {}
  const comments = fixture?.comments ?? {}
  const byKey = Object.fromEntries(issues.map((issue) => [issue.key, issue]))
  const getIssue = async (_config, key) => byKey[key] ?? null
  const getIssueComments = async (_config, key) => ({ comments: commentList(comments, key) })
  const getAllIssueComments = async (_config, key) => commentList(comments, key)
  return {
    searchJqlPages: async () => ({ issues, pageCount: 1 }),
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
