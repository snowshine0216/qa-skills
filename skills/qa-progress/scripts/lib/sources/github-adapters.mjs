import { execFileSync } from 'node:child_process'

const githubError = status => Object.assign(new Error('GITHUB_API_ERROR'), { type: 'GITHUB_API_ERROR', status })

// Replays retained search pages; unknown queries or pages are refused.
export function packageSearchPage(sourcePackage) {
  if (!Array.isArray(sourcePackage?.github)) return null
  return async ({ query, page }) => {
    const entry = sourcePackage.github.find(candidate => candidate.query === query)
    const retained = entry?.pages.find(candidate => candidate.page === page)
    if (!retained) throw githubError(400)
    if (retained.error) throw githubError(retained.error.status)
    return structuredClone(retained.response)
  }
}

const httpStatusOf = error => Number(/HTTP (\d{3})/.exec(`${error?.stderr ?? ''}`)?.[1] ?? NaN)

// Live read through the gh CLI (read-only GET search).
export function liveSearchPage(run = (args) => execFileSync('gh', args, { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 })) {
  return async ({ query, page, perPage }) => {
    try {
      return JSON.parse(run(['api', '-X', 'GET', 'search/issues', '-f', `q=${query}`, '-f', `per_page=${perPage}`, '-f', `page=${page}`]))
    } catch (error) { throw githubError(Number.isFinite(httpStatusOf(error)) ? httpStatusOf(error) : null) }
  }
}
