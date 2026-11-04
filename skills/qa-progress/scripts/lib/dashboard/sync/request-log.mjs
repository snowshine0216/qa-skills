import { readError } from '../../sources/read-status.mjs'

// M3: every provider read (RTT, RCA, GitHub, attribution) keeps one per-request timing log in its Sync receipt.
// Timings live beside the sealed evidence, never inside it: durations differ on every read, and the sealed hash
// is the source identity that identical replays must reproduce.

const entry = (index, method, path, startedMs, durationMs, error) => ({ index, method, path,
  startedMs: Math.round(startedMs), durationMs: Math.round(durationMs), ok: !error,
  status: error ? readError(error).status : null, code: error ? readError(error).code : null })

// The log is private to one read; `log()` hands out a copy.
function recorder(now) {
  const origin = now()
  let entries = []
  const timed = async (method, path, call) => {
    const startedAt = now()
    const record = error => { entries = [...entries, entry(entries.length, method, path, startedAt - origin, now() - startedAt, error)] }
    try {
      const response = await call()
      record(null)
      return response
    } catch (error) {
      record(error)
      throw error
    }
  }
  return { timed, log: () => entries.map(item => ({ ...item })) }
}

export function timedJiraRequest(request, now = () => performance.now()) {
  if (!request) return { request: null, log: () => [] }
  const { timed, log } = recorder(now)
  return { log, request: (config, method, path, body) => timed(method, path, () => request(config, method, path, body)) }
}

const searchPath = ({ page, perPage }) => `search/issues?page=${page}&per_page=${perPage}`

export function timedGithub(searchPage, now = () => performance.now()) {
  if (!searchPage) return { searchPage: null, log: () => [] }
  const { timed, log } = recorder(now)
  const search = args => timed('GET', searchPath(args), () => searchPage(args))
  const pullDetail = number => timed('GET', `pulls/${number}`, () => searchPage.pullDetail(number))
  return { log, searchPage: Object.assign(search, { pullDetail }) }
}

export const requestSummary = log => ({ count: log.length, failed: log.filter(item => !item.ok).length,
  slowestMs: log.reduce((slowest, item) => Math.max(slowest, item.durationMs), 0),
  totalMs: log.reduce((total, item) => total + item.durationMs, 0) })
