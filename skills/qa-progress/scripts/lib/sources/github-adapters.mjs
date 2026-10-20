import { execFileSync } from 'node:child_process'

const githubError = status => Object.assign(new Error('GITHUB_API_ERROR'), { type: 'GITHUB_API_ERROR', status })

const replayed = retained => {
  if (!retained) throw githubError(400)
  if (retained.error) throw githubError(retained.error.status)
  return structuredClone(retained.response)
}

// Replays retained pull-detail responses by PR number (T13-01); a missing one is refused, never invented.
function packagePullDetail(sourcePackage) {
  if (!Array.isArray(sourcePackage.githubPulls)) return null
  return async number => replayed(sourcePackage.githubPulls.find(candidate => candidate.number === number))
}

// Replays retained search pages; unknown queries or pages are refused. The reader also carries the
// pull-detail read (`pullDetail`, null when the package retains none).
export function packageSearchPage(sourcePackage) {
  if (!Array.isArray(sourcePackage?.github)) return null
  const searchPage = async ({ query, page }) =>
    replayed(sourcePackage.github.find(candidate => candidate.query === query)?.pages.find(candidate => candidate.page === page))
  return Object.assign(searchPage, { pullDetail: packagePullDetail(sourcePackage) })
}

const httpStatusOf = error => Number(/HTTP (\d{3})/.exec(`${error?.stderr ?? ''}`)?.[1] ?? NaN)

const PULL_PATH = number => `repos/mstr-kiai/web-dossier/pulls/${number}`

// Live reads through the gh CLI: read-only GET search, and GET pulls/{n} for one PR's detail (T13-01).
export function liveSearchPage(run = (args) => execFileSync('gh', args, { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 })) {
  const get = async args => {
    try {
      return JSON.parse(run(['api', '-X', 'GET', ...args]))
    } catch (error) { throw githubError(Number.isFinite(httpStatusOf(error)) ? httpStatusOf(error) : null) }
  }
  const searchPage = ({ query, page, perPage }) =>
    get(['search/issues', '-f', `q=${query}`, '-f', `per_page=${perPage}`, '-f', `page=${page}`])
  return Object.assign(searchPage, { pullDetail: number => get([PULL_PATH(number)]) })
}
