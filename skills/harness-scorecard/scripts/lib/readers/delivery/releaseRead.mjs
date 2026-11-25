// I/O: one release read (SPEC-feature-delivery §3, plan D1, D2): Jira first (features, families and
// defects, featuresRead.mjs), then GitHub for the release's defect keys (prsRead.mjs), under ONE receipt
// `delivery@<release>`. A failed population search is an error with no GitHub read; a GitHub warning
// makes the receipt partial. The PR cache is threaded through: the next release reads the updated one.
import { readRelease } from './featuresRead.mjs'
import { readReleasePrs } from './prsRead.mjs'
import { withGithub } from './receipt.mjs'

const DEFECT_LANE = 'delivery-defect'
const PR_LANE = 'delivery-pr'

// gh: { run, pace }; storedRows: the ledger's delivery rows (any release; H2: a partial Jira read carries
// the release's defect / customer rows and keeps its features' histories); cache: the PR cache.
export const readReleaseWithPrs = async ({ invoke, gh, release, config, readAt, tested, cache, storedRows = [] }) => {
  const stored = storedRows.filter((r) => r.facts?.release === release)
  const jira = await readRelease(invoke, { release, owners: config.owners, readAt, tested, stored })
  if (jira.receipt.status === 'error') return { ...jira, cache }
  const prs = await readReleasePrs({
    run: gh.run, pace: gh.pace, defectRows: jira.rows.filter((r) => r.lane === DEFECT_LANE),
    storedPrRows: stored.filter((r) => r.lane === PR_LANE), cache, config, release, readAt,
    jiraComplete: jira.receipt.status === 'ok',
  })
  return {
    rows: [...jira.rows, ...prs.rows],
    quarantine: [...jira.quarantine, ...prs.quarantine],
    receipt: withGithub(jira.receipt, { itemsRead: prs.rows.length, quarantine: prs.quarantine, warnings: prs.warnings, finishedAt: new Date().toISOString() }),
    notes: { ...jira.notes, prs: prs.notes },
    cache: prs.cache,
  }
}
