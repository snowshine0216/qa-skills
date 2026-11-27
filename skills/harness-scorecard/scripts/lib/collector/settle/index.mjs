// settle: join the readers' rows into the rows the ledger stores. Pure; runs in memory before
// the write, so a reader's raw row (e.g. a fix-jobs task) is never counted by mistake.
// Order matters: fix-jobs tasks become direct fixes first, a direct fix with no recorded PR finds its PR
// on GitHub (fixPrs.mjs), defects get their evidence, fix outcomes see every settled fix row, escapes
// are marked once the run list is known, re-reported run issues take an earlier run's key
// (recurrence.mjs), and the run units are linked to their task-metric records last (usage.mjs). Expected defects are
// not rows: run.detection computes them from corrected defect rows (metrics/runDetection.mjs,
// SPEC-nft-authentic §4.4).
import { directFixes, normalizePr } from './fixDirect.mjs'
import { matchFixPrs } from './fixPrs.mjs'
import { settleFixOutcomes } from './fixOutcome.mjs'
import { markEscapes } from './escapes.mjs'
import { linkAuthorPrs } from './authorPrs.mjs'
import { linkDefects } from './links.mjs'
import { linkRecords } from './usage.mjs'
import { linkRecurrences } from './recurrence.mjs'

const prMapOf = (prs) => new Map((prs ?? []).map((p) => [normalizePr(`${p.repo}#${p.number}`), p]))

// prs: PR records (GitHub reader); defectEvidence: { KEY: merged PR count }; runs: run list
// from the run reader or null; carried: already-settled stored rows of sources this collect did
// not read (collector/merge.mjs carriedRows). They join the records only; a fresh row with the same id wins.
// readAt: the collect time, stamped on PR rows no author run produced (authorPrs.mjs).
export const settle = ({ rows, prs = [], defectEvidence = {}, runs = null, asOf, readAt = `${asOf}T00:00:00.000Z`, carried = [] }) => {
  const prMap = prMapOf(prs)
  const joined = matchFixPrs(directFixes(rows), prMap)
  const defects = linkDefects(joined, defectEvidence)
  const fixes = settleFixOutcomes(defects, prMap, asOf)
  const authored = linkAuthorPrs(fixes, prMap, readAt)
  const settled = linkRecurrences(markEscapes(authored, runs))
  const fresh = new Set(settled.map((r) => r.id))
  return linkRecords([...settled, ...carried.filter((r) => !fresh.has(r.id))])
}
