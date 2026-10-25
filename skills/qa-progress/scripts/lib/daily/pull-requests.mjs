import { suggestionFacts } from '../pr/suggest.mjs'
// Detail is authoritative for merge time. Failures never fall back to updated/fetch time.
export async function dailyPullRequests(search, github) {
  let issues = [], suggestions = {}, gaps = []
  for (const item of search.issues) {
    try {
      if (!github?.pullDetail) throw new Error('DETAIL_UNAVAILABLE')
      const pull = await github.pullDetail(item.number)
      const facts = suggestionFacts(item, { state: 'ok', pull })
      issues = [...issues, { ...item, pull_request: { ...item.pull_request, merged_at: pull.merged_at ?? null } }]
      suggestions = { ...suggestions, [item.number]: facts }
    } catch {
      gaps = [...gaps, { code: 'detail-unavailable', key: `web-dossier#${item.number}`, message: 'PR merge detail unavailable.' }]
    }
  }
  return { search: { ...search, issues }, suggestions, gaps }
}
