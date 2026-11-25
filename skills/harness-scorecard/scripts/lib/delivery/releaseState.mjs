// One line per tracked release for the Releases panel and `delivery-release list` (SPEC-feature-delivery
// §3.1). Pure. releaseDate comes from the stored delivery-feature rows; state is 'never synced' until a
// delivery@<r> receipt exists, then 'frozen' 90 days after the release date, else 'live'. The last
// sync is the latest delivery@<r> receipt; its counts (features, ER stories, defects, PRs read) are the
// release's stored rows (a complete read retires what it did not see), and none after a failed read.
import { storedReleaseDate } from '../readers/delivery/plan.mjs'
import { frozen } from './releases.mjs'
import { deliveryReceiptId } from './sourceIds.mjs'

const latestReceipt = (receipts, release) => receipts.filter((r) => r?.sourceId === deliveryReceiptId(release)).at(-1) ?? null

const kindCount = (rows, release, kind) => rows.filter((r) => r?.lane === 'delivery-feature' && r.facts?.release === release && r.facts?.kind === kind).length

// Distinct values of `key` over the release's rows of `lane`: a defect joined to two features (M3) is one
// defect read, and a PR carrying two defect keys (one delivery-pr row per key) is one PR read.
const distinctCount = (rows, release, lane, key) =>
  new Set(rows.filter((r) => r?.lane === lane && r.facts?.release === release).map((r) => key(r.facts))).size
const defectKey = (f) => f.key
const prKey = (f) => `${f.repo}#${f.number}`

const lastSyncOf = (receipt, rows, release) => {
  const failed = receipt.status === 'error'
  return {
    at: receipt.finishedAt ?? null,
    status: receipt.status,
    features: failed ? null : kindCount(rows, release, 'feature'),
    erStories: failed ? null : kindCount(rows, release, 'er-story'),
    defects: failed ? null : distinctCount(rows, release, 'delivery-defect', defectKey),
    prs: failed ? null : distinctCount(rows, release, 'delivery-pr', prKey),
    warnings: (receipt.warnings ?? []).length,
    error: receipt.error ?? null,
  }
}

const stateOf = (receipt, releaseDate, asOf) => {
  if (!receipt) return 'never synced'
  return frozen(releaseDate, asOf) ? 'frozen' : 'live'
}

// tracked: [release]; rows: latest ledger rows; receipts: every stored receipt, oldest first; asOf: YYYY-MM-DD.
export const releaseStates = ({ tracked, rows = [], receipts = [], asOf }) => tracked.map((release) => {
  const receipt = latestReceipt(receipts, release)
  const releaseDate = storedReleaseDate(rows, release)
  return { release, releaseDate, state: stateOf(receipt, releaseDate, asOf), lastSync: receipt ? lastSyncOf(receipt, rows, release) : null }
})
