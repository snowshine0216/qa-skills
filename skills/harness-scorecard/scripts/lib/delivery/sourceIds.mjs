// Receipt ids and row source kinds of the delivery source (plan D2). Pure. One receipt per release
// (`delivery@26.12`); its rows carry `delivery-jira@26.12` (features, defects) and `delivery-github@26.12` (PRs).
// A complete receipt retires only its own release's kinds, so syncing one release never touches another.
const KIND_RE = /^delivery-(?:jira|github)@(.+)$/
const RECEIPT_RE = /^delivery@(.+)$/

export const DELIVERY_SOURCE = 'delivery'
export const deliveryReceiptId = (release) => `${DELIVERY_SOURCE}@${release}`
export const deliveryKind = (origin, release) => `delivery-${origin}@${release}`

export const releaseOfKind = (kind) => KIND_RE.exec(kind ?? '')?.[1] ?? null
export const releaseOfReceipt = (sourceId) => RECEIPT_RE.exec(sourceId ?? '')?.[1] ?? null

// The source kinds a completed release read retires. A partial GitHub read carries the PR rows of keys
// it did not search (readers/delivery/prsRead.mjs), so retiring the GitHub kind never drops them.
export const retiredKinds = (release) => [deliveryKind('jira', release), deliveryKind('github', release)]
