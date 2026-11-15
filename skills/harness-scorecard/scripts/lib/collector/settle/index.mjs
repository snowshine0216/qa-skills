// settle: join the readers' rows into the rows the ledger stores. Pure; runs in memory before
// the write, so a reader's raw row (e.g. a fix-jobs task) is never counted by mistake.
// Order matters: fix-jobs tasks are placed first, defects get their evidence before expected
// defects are judged real, and fix outcomes see every settled fix row.
import { joinFixJobs, normalizePr } from './fixJoin.mjs'
import { settleFixOutcomes } from './fixOutcome.mjs'
import { expectedDefects, linkAuthorPrs, linkDefects } from './links.mjs'

const prMapOf = (prs) => new Map((prs ?? []).map((p) => [normalizePr(`${p.repo}#${p.number}`), p]))

// prs: PR records (GitHub reader); defectEvidence: { KEY: merged PR count }; runs: run list
// from the run reader or null.
export const settle = ({ rows, prs = [], defectEvidence = {}, runs = null, asOf }) => {
  const prMap = prMapOf(prs)
  const joined = joinFixJobs(rows)
  const defects = linkDefects(joined, defectEvidence)
  const fixes = settleFixOutcomes(defects, prMap, asOf)
  const authored = linkAuthorPrs(fixes, prMap)
  return [...authored, ...expectedDefects(authored, asOf, runs)]
}
