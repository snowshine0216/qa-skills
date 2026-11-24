// I/O: the defects of one release's feature families (SPEC-feature-delivery §2, §4). Jira only through
// the invoker. Two kinds of token-paged search: `parent in (…)` over every family key (chunks of 50),
// and one `issue in linkedIssues(KEY)` per feature key. Never throws: a failed search is a warning
// (mergeSearches), so the release receipt is partial and the rows read so far are kept.
import { mapLimit } from '../jira/client.mjs'
import { mergeSearches, searchAll } from '../jira/search.mjs'
import { DEFECT_FIELDS, defectLinkJqls, defectParentJqls, defectRows } from './defects.mjs'

const CONCURRENCY = 4

const searchChunks = async (invoke, name, jqls) =>
  mergeSearches(name, await mapLimit(jqls, CONCURRENCY, (jql) => searchAll(invoke, { name, jql, fields: [...DEFECT_FIELDS] })))

const joinedBySplit = (rows) => ({
  parent: rows.filter((r) => r.facts.joinedBy === 'parent').length,
  link: rows.filter((r) => r.facts.joinedBy === 'link').length,
})

// features: [{ key, familyKeys }] → { rows, quarantine (bad issues), searches (their own quarantine and warnings), notes }.
export const readDefects = async (invoke, { features, release, readAt }) => {
  const parents = await searchChunks(invoke, 'defects-parent', defectParentJqls(features.flatMap((f) => f.familyKeys)))
  const links = await searchChunks(invoke, 'defects-link', defectLinkJqls(features.map((f) => f.key)))
  const searches = [parents, links]
  const { rows, quarantine } = defectRows({ issues: [...parents.issues, ...links.issues], features, release, readAt })
  return {
    rows,
    quarantine,
    searches,
    notes: { defects: new Set(rows.map((r) => r.facts.key)).size, defectRows: rows.length, joinedBy: joinedBySplit(rows) },
  }
}
