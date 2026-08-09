export const INVENTORY_STATUSES = Object.freeze([
  Object.freeze({ value: 'draft', label: 'Draft', tone: '' }),
  Object.freeze({ value: 'needs-review', label: 'Needs review', tone: 'warn' }),
  Object.freeze({ value: 'needs-process', label: 'Needs process', tone: '' }),
  Object.freeze({ value: 'changes-requested', label: 'Changes requested', tone: 'warn' }),
  Object.freeze({ value: 'published', label: 'Published', tone: 'good' }),
  Object.freeze({ value: 'processed', label: 'Processed', tone: 'good' }),
  Object.freeze({ value: 'rejected', label: 'Rejected', tone: 'bad' }),
])

const labels = new Map(INVENTORY_STATUSES.map(({ value, label }) => [value, label]))
const tones = new Map(INVENTORY_STATUSES.map(({ value, tone }) => [value, tone]))
const initialCounts = () => Object.fromEntries(INVENTORY_STATUSES.map(({ value }) => [value, 0]))

export const inventoryStatusLabel = value => labels.get(value) ?? value
export const inventoryStatusTone = value => tones.get(value) ?? ''

export const countInventoryStatuses = artifacts => (artifacts ?? []).reduce((counts, artifact) => {
  const status = artifact?.status
  return Object.hasOwn(counts, status) ? { ...counts, [status]: counts[status] + 1 } : counts
}, initialCounts())
