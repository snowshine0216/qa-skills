// I/O: one release read (SPEC-feature-delivery §3, plan D1, D2): Jira first (features, families and
// defects, featuresRead.mjs), then GitHub for the release's defect keys (prsRead.mjs), under ONE receipt
// `delivery@<release>`. A failed population search is an error with no GitHub read; a GitHub warning
// makes the receipt partial. The PR cache is threaded through: the next release reads the updated one.
// T8: then the blame of the release's customer defects (blameRead.mjs, SPEC § 15), same receipt; the blame
// cache is threaded the same way.
import { readReleaseBlame } from './blameRead.mjs'
import { readRelease } from './featuresRead.mjs'
import { emptyBlameCache } from './blameCache.mjs'
import { readReleasePrs } from './prsRead.mjs'
import { withGithub } from './receipt.mjs'

const DEFECT_LANE = 'delivery-defect'
const PR_LANE = 'delivery-pr'
const CUSTOMER_LANE = 'delivery-customer'
const BLAME_LANE = 'delivery-blame'

// gh: { run, pace }; storedRows: the ledger's delivery rows (any release; H2: a partial Jira read carries
// the release's defect / customer rows and keeps its features' histories); cache: the PR cache.
const readBlame = ({ gh, jira, stored, prCache, blameCache, config, release, readAt }) => readReleaseBlame({
  run: gh.run, pace: gh.pace, blamePace: gh.blamePace, customerRows: jira.rows.filter((r) => r.lane === CUSTOMER_LANE),
  familyDefectKeys: new Set(jira.rows.filter((r) => r.lane === DEFECT_LANE).map((r) => r.facts.key)),
  storedBlameRows: stored.filter((r) => r.lane === BLAME_LANE), prCache, blameCache, config, release, readAt,
  jiraComplete: jira.receipt.status === 'ok',
})

// blameCache: the blame cache (T8); null skips nothing, an empty cache is used.
export const readReleaseWithPrs = async ({ invoke, gh, release, config, readAt, tested, cache, blameCache, storedRows = [] }) => {
  const stored = storedRows.filter((r) => r.facts?.release === release)
  const jira = await readRelease(invoke, { release, owners: config.owners, readAt, tested, stored })
  if (jira.receipt.status === 'error') return { ...jira, cache, blameCache }
  const prs = await readReleasePrs({
    run: gh.run, pace: gh.pace, defectRows: jira.rows.filter((r) => r.lane === DEFECT_LANE),
    storedPrRows: stored.filter((r) => r.lane === PR_LANE), cache, config, release, readAt,
    jiraComplete: jira.receipt.status === 'ok',
  })
  const blame = await readBlame({ gh, jira, stored, prCache: prs.cache, blameCache: blameCache ?? emptyBlameCache(), config, release, readAt })
  const github = { itemsRead: prs.rows.length + blame.rows.length, quarantine: [...prs.quarantine, ...blame.quarantine], warnings: [...prs.warnings, ...blame.warnings] }
  return {
    rows: [...jira.rows, ...prs.rows, ...blame.rows],
    quarantine: [...jira.quarantine, ...github.quarantine],
    receipt: withGithub(jira.receipt, { ...github, finishedAt: new Date().toISOString() }),
    notes: { ...jira.notes, prs: prs.notes, blame: blame.notes },
    cache: blame.prCache,
    blameCache: blame.blameCache,
  }
}
