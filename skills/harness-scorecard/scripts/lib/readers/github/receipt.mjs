// The `github` receipt and the run notes. Pure. Receipts keep counts and reasons, never credentials.
const statusOf = ({ error, quarantine, warnings }) => {
  if (error) return 'error'
  return quarantine.length || warnings.length ? 'partial' : 'ok'
}

export const buildReceipt = ({ prs, quarantine, warnings, error, startedAt, finishedAt, ghCalls }) => ({
  sourceId: 'github', startedAt, finishedAt,
  status: statusOf({ error, quarantine, warnings }),
  itemsRead: prs.length, itemsExpected: null,
  quarantined: quarantine, warnings, error: error ?? null, ghCalls,
})

const tally = (values) => values.reduce((acc, value) => ({ ...acc, [value]: (acc[value] ?? 0) + 1 }), {})

export const summarize = ({ prs, warnings, defectEvidence, searchedKeys = 0, error }) => ({
  error: error ?? null,
  byRepo: Object.fromEntries([...new Set(prs.map((pr) => pr.repo))].map((repo) => [repo, tally(prs.filter((pr) => pr.repo === repo).map((pr) => pr.state))])),
  firstCiGreen: tally(prs.map((pr) => String(pr.firstCiGreen))),
  reverted: prs.filter((pr) => pr.reverted !== null).length,
  riskyFlags: tally(prs.flatMap((pr) => pr.risky ?? [])),
  aiQa: tally(prs.map((pr) => pr.aiQa.status)),
  tcJoinable: prs.filter((pr) => pr.tcs.length > 0).length,
  searchedKeys,
  keysWithMergedEvidence: Object.entries(defectEvidence).filter(([, e]) => e.mergedPrs > 0).map(([key]) => key).sort(),
  warnings: warnings.length,
})
