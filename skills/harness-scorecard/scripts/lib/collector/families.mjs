// Source families: which receipt owns a row's source kind, and which families a run may retire.
// Pure. A family retires rows only when its read completed (receipt ok or partial); an error or an
// unavailable source keeps every row it wrote before.
const COMPLETE = ['ok', 'partial']
const GROK_RECEIPTS = ['grok-summary-json', 'grok-hand-report', 'grok-fix-artifacts']

// receipt sourceId → the row source-kind prefix it owns.
const FAMILY = {
  'qa-wdio-fix-jobs': 'fixjobs-',
  'qa-test-plan': 'qa-test-plan',
  'qa-test-run': 'qa-test-run',
  'qa-wdio-author': 'author-',
  jira: 'jira-',
}

const KIND_TO_RECEIPT = [
  [/^grok-(summary-json|review-html)$/, 'grok-summary-json'],
  [/^grok-hand-report$/, 'grok-hand-report'],
  [/^grok-fix-artifacts$/, 'grok-fix-artifacts'],
  [/^fixjobs-/, 'qa-wdio-fix-jobs'],
  [/^qa-test-plan$/, 'qa-test-plan'],
  [/^qa-test-run$/, 'qa-test-run'],
  [/^author-/, 'qa-wdio-author'],
  [/^jira-/, 'jira'],
]

export const receiptOfKind = (kind) => KIND_TO_RECEIPT.find(([re]) => re.test(kind ?? ''))?.[1] ?? null

const completeIds = (receipts) => new Set(receipts.filter((r) => COMPLETE.includes(r.status)).map((r) => r.sourceId))

export const retireFamilies = (receipts) => {
  const complete = completeIds(receipts)
  const grok = GROK_RECEIPTS.every((id) => complete.has(id)) ? ['grok-'] : []
  const others = Object.entries(FAMILY).filter(([id]) => complete.has(id)).map(([, prefix]) => prefix)
  return [...grok, ...others].sort()
}
