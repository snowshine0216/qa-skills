// Source families: which receipt owns a row's source kind, and which families a run may retire.
// Pure. A family retires rows only when its read completed (receipt ok or partial); an error or an
// unavailable source keeps every row it wrote before. Delivery families are per release (plan D2):
// receipt `delivery@<r>` owns exactly the kinds of release <r> (lib/delivery/sourceIds.mjs).
import { DELIVERY_SOURCE, deliveryReceiptId, releaseOfKind, releaseOfReceipt, retiredKinds } from '../delivery/sourceIds.mjs'

const COMPLETE = ['ok', 'partial']
const AREVIEW_RECEIPTS = ['areview-summary', 'areview-hand', 'areview-outcomes', 'areview-fix']

// receipt sourceId → the row source-kind prefix it owns.
const FAMILY = {
  'qa-wdio-fix-jobs': 'fixjobs-',
  'qa-test-plan': 'qa-test-plan',
  'qa-test-run': 'qa-test-run',
  'qa-wdio-author': 'author-',
  // SPEC-nft-feature-stage §2: the explore-run rows of the qa-test-explore run folders.
  'qa-test-explore': 'qa-test-explore',
  jira: 'jira-',
  // The formal source (SPEC-scorecard-formal-tab §1): one receipt per input, each owning its kinds only.
  'formal-tlc': 'formal-tlc-',
  'formal-plans': 'formal-plan-',
  'formal-pbt': 'formal-pbt-',
  'formal-base': 'formal-base-',
  // T6: the causation rows of customer-defect-analysis (one receipt, not per release; never a delivery-<origin>@ kind).
  'delivery-causation': 'delivery-causation',
  // The taskmetrics source (SPEC D6): one receipt, one row kind.
  taskmetrics: 'taskmetrics',
  // SPEC-records-only (T41): the usage source reads stamps only and writes no row, so its first complete read
  // retires the stored session-usage (usage-claude, usage-codex) and run-cost (usage-run-cost) rows as one family.
  // Retired revisions stay stored for the backfill (backfill/ledgerRead.mjs); a later read finds none left to retire.
  usage: 'usage-',
}

const KIND_TO_RECEIPT = [
  [/^fixjobs-/, 'qa-wdio-fix-jobs'],
  [/^qa-test-plan$/, 'qa-test-plan'],
  [/^qa-test-run$/, 'qa-test-run'],
  [/^author-/, 'qa-wdio-author'],
  [/^qa-test-explore$/, 'qa-test-explore'],
  [/^jira-/, 'jira'],
  [/^usage-/, 'usage'],
  [/^areview-case$/, 'areview-summary'],
  [/^areview-run$/, 'areview-summary'],
  [/^areview-outcome$/, 'areview-outcomes'],
  [/^areview-schedule$/, 'areview-outcomes'],
  [/^areview-schedule-settings$/, 'areview-outcomes'],
  [/^areview-fix$/, 'areview-fix'],
  [/^formal-tlc-/, 'formal-tlc'],
  [/^formal-plan-/, 'formal-plans'],
  [/^formal-pbt-/, 'formal-pbt'],
  [/^formal-base-/, 'formal-base'],
  [/^delivery-causation$/, 'delivery-causation'],
  [/^taskmetrics$/, 'taskmetrics'],
]

export const receiptOfKind = (kind) => {
  const release = releaseOfKind(kind)
  if (release) return deliveryReceiptId(release)
  return KIND_TO_RECEIPT.find(([re]) => re.test(kind ?? ''))?.[1] ?? null
}

// collect source (`--sources`) → the receipts its reader writes. The retired Grok source has none: its
// stored rows are never retired, only hidden where the ledger is read (ledger/origin.mjs isGrokRow).
// `delivery` also has one receipt per release read, not listed here (delivery/plan.mjs names them); its fixed
// receipt is the causation read's (T6).
export const RECEIPT_IDS = Object.freeze({
  fixjobs: ['qa-wdio-fix-jobs'],
  skills: ['qa-test-plan', 'qa-test-run', 'qa-wdio-author', 'qa-test-explore'], jira: ['jira'], github: ['github'], usage: ['usage'],
  areview: AREVIEW_RECEIPTS,
  formal: ['formal-tlc', 'formal-plans', 'formal-pbt', 'formal-base'],
  delivery: ['delivery-causation'],
  taskmetrics: ['taskmetrics'],
})

// The collect source that writes a row of this source kind, or null.
export const sourceOfKind = (kind) => {
  const receipt = receiptOfKind(kind)
  if (releaseOfReceipt(receipt)) return DELIVERY_SOURCE
  return Object.keys(RECEIPT_IDS).find((source) => RECEIPT_IDS[source].includes(receipt)) ?? null
}

// Exact kinds, never prefixes: `delivery-jira@26.12` is a prefix of `delivery-jira@26.12.1`.
const deliveryFamilies = (complete) =>
  [...complete].map(releaseOfReceipt).filter(Boolean).sort().flatMap(retiredKinds).map((exact) => ({ exact }))

const completeIds = (receipts) => new Set(receipts.filter((r) => COMPLETE.includes(r.status)).map((r) => r.sourceId))

export const retireFamilies = (receipts) => {
  const complete = completeIds(receipts)
  const areview = AREVIEW_RECEIPTS.every((id) => complete.has(id)) ? ['areview-'] : []
  const others = Object.entries(FAMILY).filter(([id]) => complete.has(id)).map(([, prefix]) => prefix)
  return [...[...areview, ...others].sort(), ...deliveryFamilies(complete)]
}
