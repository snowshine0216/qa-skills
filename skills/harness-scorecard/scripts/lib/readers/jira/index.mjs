// readJira: Jira (GET only, through jira-read.sh) → { rows, quarantine, receipts, notes, seenKeys }.
// `features` ({ keys, stored }) names the features of the plan, run and author lanes; each is
// fetched by key into a display-only feature row (featureRead.mjs, spec §4.8).
// I/O edge; everything after each read is pure. Never throws for auth/network failures: the
// receipt says `error` with the code only. Seen keys are returned as observations; the caller
// (collector) persists them.
import { detectArchived } from './archivedRead.mjs'
import { normalizeSeenKeys } from './archived.mjs'
import { createInvoker } from './client.mjs'
import { storedFields } from './facts.mjs'
import { readFeatures } from './featureRead.mjs'
import { displayFieldCounts } from './features.mjs'
import { discoverFields } from './fields.mjs'
import { doneStatusNames, readHistories } from './history.mjs'
import { isDefectType } from './ownership.mjs'
import { readOwnership } from './ownershipRead.mjs'
import { aiLabelJql, claimTextJql, KEY_RE, searchFields, TEXT_FIELDS, TEXT_PAGE_SIZE } from './query.mjs'
import { jiraReceipt, ownerScopeOf, searchWarnings } from './receipt.mjs'
import { CONSUMPTION_QA_OWNERS } from '../../../../../../lib/qa-owners/consumption.mjs'
import { issueRows } from './rows.mjs'
import { searchAll } from './search.mjs'
import { tcIdsByKey } from './tcIds.mjs'

const NO_IDS = { qaOwner: null, affectedCustomers: null, regression: null }

const errorResult = ({ code, seen, startedAt, calls, notes = {} }) => ({
  rows: [],
  quarantine: [],
  receipts: [jiraReceipt({ startedAt, finishedAt: new Date().toISOString(), error: code, calls })],
  notes,
  seenKeys: seen.map((key) => ({ key, observation: { kind: 'search-failed' } })),
})

const discover = (result) => {
  if (!result.ok) return { ids: NO_IDS, notes: [{ code: 'FIELDS_UNREADABLE', error: result.code }], quarantine: [] }
  const found = discoverFields(result.body)
  if (!found.ok) return { ids: NO_IDS, notes: [{ code: 'FIELDS_UNREADABLE', error: found.reason }], quarantine: [{ ref: 'jira:field', reason: found.reason, detail: null }] }
  return { ids: found.ids, notes: found.notes, quarantine: [] }
}

// AI-search issues first, then owned-feature defects; one stored record per key.
const storeAll = (aiIssues, linkedIssues, ids) => {
  const parsed = [...aiIssues.map((issue) => ({ issue, ai: true })), ...linkedIssues.map((issue) => ({ issue, ai: false }))]
    .map(({ issue, ai }) => ({ ai, result: storedFields(issue, ids) }))
  const firstByKey = parsed.filter((p) => p.result.ok).reduce((map, p) => (map.has(p.result.stored.key) ? map : new Map(map).set(p.result.stored.key, p)), new Map())
  const stored = [...firstByKey.values()].filter((p) => p.ai || isDefectType(p.result.stored.issuetype))
  const quarantine = parsed.filter((p) => !p.result.ok).map((p) => ({ ref: p.result.key ? `jira:${p.result.key}` : 'jira:unknown', reason: p.result.reason, detail: null }))
  return { stored: stored.map((p) => ({ ...p.result.stored })), aiKeys: stored.filter((p) => p.ai).map((p) => p.result.stored.key), quarantine }
}

// TC ids named in AI-claimed defects (SPEC-by-function §2). A failed or partial text search
// leaves the ids it could not read empty and adds a warning; it never fails the Jira source.
const readTcIds = async (invoke, cutoff) => {
  const search = await searchAll(invoke, { name: 'claim-text', jql: claimTextJql(cutoff), fields: [...TEXT_FIELDS], pageSize: TEXT_PAGE_SIZE })
  const warnings = search.status === 'complete' ? [] : [{ code: 'TC_TEXT_SEARCH_INCOMPLETE', search: 'claim-text', status: search.status, error: search.error ?? null, ref: 'jira:search:claim-text', reason: `TC_TEXT_SEARCH_${String(search.status).toUpperCase()}` }]
  return { byKey: search.status === 'error' ? new Map() : tcIdsByKey(search.issues), warnings }
}

const listedKeysOf = (issues) => new Set(issues.map((i) => i?.key).filter((key) => typeof key === 'string' && KEY_RE.test(key)))

const countBy = (items, keyOf) => items.reduce((acc, item) => [keyOf(item)].flat().reduce((a, k) => ({ ...a, [k]: (a[k] ?? 0) + 1 }), acc), {})

const summaryNotes = ({ fieldNotes, searches, stored, aiKeys, ownership, archived, rows, features }) => ({
  fields: fieldNotes,
  searches: searches.map((s) => ({ name: s.name, status: s.status, issues: s.issues.length })),
  aiIssues: aiKeys.length,
  aiByProject: countBy(stored.filter((s) => aiKeys.includes(s.key)), (s) => s.project),
  aiByLabel: countBy(stored.filter((s) => aiKeys.includes(s.key)), (s) => s.labels),
  ownedFeatures: ownership.available ? ownership.features.size : null,
  defectsOnOwnedFeatures: rows.filter((r) => r.lane === 'defect' && r.facts.onOwnedFeature).length,
  archived: archived.notes,
  archiveFetches: archived.fetchedNotes,
  features: features.notes,
  displayFields: displayFieldCounts([...rows, ...features.rows]),
})

// owners: the QA owner roster whose ownership makes a defect eligible (default the QA consumption team,
// lib/qa-owners); an empty roster reads only yours.
export const readJira = async ({ readAt = new Date().toISOString(), cutoff = '2026-10-01', seenKeys = [], features: featureInput = {}, owners = CONSUMPTION_QA_OWNERS, scriptPath, run, timeoutMs } = {}) => {
  const startedAt = new Date().toISOString()
  const client = createInvoker({ scriptPath, run, timeoutMs })
  const seen = normalizeSeenKeys(seenKeys)
  const fieldsResult = await client.invoke(['fields'])
  if (!fieldsResult.ok && fieldsResult.code !== 'MALFORMED') return errorResult({ code: fieldsResult.code, seen, startedAt, calls: client.calls() })
  const { ids, notes: fieldNotes, quarantine: fieldQuarantine } = discover(fieldsResult)

  const ai = await searchAll(client.invoke, { name: 'ai-label', jql: aiLabelJql(cutoff), fields: searchFields(ids) })
  if (ai.status === 'error') return errorResult({ code: ai.error, seen, startedAt, calls: client.calls(), notes: { fields: fieldNotes } })
  const text = await readTcIds(client.invoke, cutoff)
  const owned = await readOwnership(client.invoke, { ids, cutoff, accounts: owners.accounts })
  const { stored: plain, aiKeys, quarantine: issueQuarantine } = storeAll(ai.issues, owned.linkedIssues, ids)
  const stored = plain.map((s) => ({ ...s, tcIds: text.byKey.get(s.key) ?? [] }))
  const histories = await readHistories(client.invoke, aiKeys, doneStatusNames([...ai.issues, ...owned.linkedIssues]))
  const rows = stored.flatMap((s) => issueRows(s, { ownership: owned.ownership, history: histories.byKey.get(s.key) ?? null, readAt }))

  const listed = listedKeysOf(ai.issues)
  const archived = await detectArchived(client.invoke, { seenKeys: seen, listedKeys: listed, searchStatus: ai.status, readAt })
  const features = await readFeatures(client.invoke, { keys: featureInput.keys ?? [], stored: featureInput.stored ?? [], readAt })
  const searches = [ai, ...owned.searches]
  const quarantine = [...fieldQuarantine, ...searches.flatMap((s) => s.quarantine), ...issueQuarantine, ...histories.quarantine]
  const warnings = [...fieldNotes, ...searchWarnings(searches), ...text.warnings, ...histories.warnings, ...archived.warnings]
  const allRows = [...rows, ...archived.rows, ...features.rows]
  return {
    rows: allRows,
    quarantine,
    receipts: [jiraReceipt({ startedAt, finishedAt: new Date().toISOString(), itemsRead: stored.length, quarantine, warnings, calls: client.calls(), ownerScope: owned.ownership.available ? ownerScopeOf(owners) : null })],
    notes: summaryNotes({ fieldNotes, searches, stored, aiKeys, ownership: owned.ownership, archived, rows, features }),
    seenKeys: [...[...listed].sort().map((key) => ({ key, observation: { kind: 'listed' } })), ...archived.observations],
  }
}
