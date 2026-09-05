import { readFileSync } from 'node:fs'

export function createFixtureAdapter(fixture) {
  const issues = fixture?.issues ?? []
  const changelogs = fixture?.changelogs ?? {}
  const comments = fixture?.comments ?? {}
  const byKey = Object.fromEntries(issues.map((issue) => [issue.key, issue]))
  const getIssue = async (_config, key) => byKey[key] ?? null
  const getIssueComments = async (_config, key) => ({
    comments: (comments[key] ?? []).map((item) => (
      typeof item === 'string' ? { body: item } : item
    )),
  })
  return {
    searchJqlPages: async () => ({ issues }),
    getAllIssueChangelog: async (_config, key) => changelogs[key] ?? [],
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
