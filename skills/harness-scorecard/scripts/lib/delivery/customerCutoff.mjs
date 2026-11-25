// The customer-defect cutoff (SPEC-feature-delivery §5, customer.by-feature: a customer defect is one
// "created ≥ 2026-10-01"). Pure. The one place the date lives: the customer search starts at
// max(cutoff, the release's earliest first In Progress day) (readers/delivery/customers.mjs), and the
// metrics count no family or customer defect created before it (metrics/delivery/attributed.mjs).
export const CUSTOMER_CUTOFF = '2026-10-01'

// A day (YYYY-MM-DD) or null → the later of it and the cutoff; null stays null (no search).
export const sinceDay = (day) => (day === null ? null : [day, CUSTOMER_CUTOFF].sort().at(-1))

// created (an instant) on or after the cutoff day, taken as UTC midnight.
export const onOrAfterCutoff = (created) => Date.parse(created) >= Date.parse(`${CUSTOMER_CUTOFF}T00:00:00.000Z`)
