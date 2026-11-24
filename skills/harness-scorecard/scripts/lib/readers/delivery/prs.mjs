// delivery-pr rows (SPEC-feature-delivery §4 lane, plan D3): one per (PR, defect key) × release. Pure.
// A record (prSearch.mjs, fresh or from the cache) → the same row, so a cached read writes no new revision.
// A merged PR's closedAt is its merge time (gh search gives no mergedAt). authorClass is 'moss' when the
// author is the configured MOSS login; the MOSS label is recorded but never decides the class (§5.1).
import { rowId } from '../../../../../../lib/scorecard-ledger/rowId.mjs'
import { deliveryKind } from '../../delivery/sourceIds.mjs'
import { storedHash } from '../jira/rows.mjs'

export const DELIVERY_PR_LANE = 'delivery-pr'

// T5: only a closed (unmerged) MOSS PR carries closeComment ({ author, createdAt, body } or null when
// none qualifies or it was not read yet), so no other row's digest changes.
const closeCommentFact = (record, isMoss) =>
  (isMoss && record.state === 'closed' ? { closeComment: record.closeComment ?? null } : {})

export const prFacts = ({ record, key, release, config }) => {
  const isMoss = record.author === config.mossLogin
  return {
    key, release, repo: record.repo, number: record.number, url: record.url, author: record.author,
    authorClass: isMoss ? 'moss' : 'person', state: record.state,
    createdAt: record.createdAt, mergedAt: record.state === 'merged' ? record.closedAt : null, closedAt: record.closedAt,
    labels: [...record.labels], mossLabel: record.labels.includes(config.mossLabel), ...closeCommentFact(record, isMoss),
  }
}

export const prRow = ({ readAt, ...input }) => {
  const facts = prFacts(input)
  const pr = `${facts.repo}#${facts.number}`
  return {
    id: rowId(DELIVERY_PR_LANE, input.release, pr, facts.key), lane: DELIVERY_PR_LANE, date: facts.createdAt.slice(0, 10),
    project: facts.key.split('-')[0], view: null, job: null, model: null, facts,
    source: { kind: deliveryKind('github', input.release), ref: `github:${pr}`, hash: storedHash(facts), readAt },
  }
}

// [{ key, prs: [record] }] → rows, in key then PR order.
export const prRowsOf = (entries, { release, config, readAt }) =>
  entries.flatMap(({ key, prs }) => prs.map((record) => prRow({ record, key, release, config, readAt })))
