import { describe, expect, it } from 'vitest'
import {
  INVENTORY_STATUSES, countInventoryStatuses, inventoryStatusLabel, inventoryStatusTone,
} from '../static/inventoryStatusPresentation.js'
import { projectInventory } from '../lib/projectedInventory.mjs'

const statuses = ['draft', 'needs-review', 'needs-process', 'changes-requested', 'published', 'processed', 'rejected']

describe('inventory status presentation', () => {
  it('declares the complete ordered status catalog', () => {
    expect(INVENTORY_STATUSES).toEqual([
      { value: 'draft', label: 'Draft', tone: '' },
      { value: 'needs-review', label: 'Needs review', tone: 'warn' },
      { value: 'needs-process', label: 'Needs process', tone: '' },
      { value: 'changes-requested', label: 'Changes requested', tone: 'warn' },
      { value: 'published', label: 'Published', tone: 'good' },
      { value: 'processed', label: 'Processed', tone: 'good' },
      { value: 'rejected', label: 'Rejected', tone: 'bad' },
    ])
  })

  it('labels and tones known statuses while keeping unknown values neutral', () => {
    expect(inventoryStatusLabel('changes-requested')).toBe('Changes requested')
    expect(inventoryStatusTone('rejected')).toBe('bad')
    expect(inventoryStatusLabel('future-status')).toBe('future-status')
    expect(inventoryStatusTone('future-status')).toBe('')
  })

  it('counts every catalog status including zeros', () => {
    expect(countInventoryStatuses(statuses.map(status => ({ status })))).toEqual({
      draft: 1, 'needs-review': 1, 'needs-process': 1, 'changes-requested': 1,
      published: 1, processed: 1, rejected: 1,
    })
    expect(countInventoryStatuses([])).toEqual(Object.fromEntries(statuses.map(status => [status, 0])))
  })

  it('does not inflate Draft counts with current system or unknown operator records', () => {
    const inventory = projectInventory([
      { artifact_id: 'system:current', category: 'system', status: 'current', digest: 'sha256:current' },
      { artifact_id: 'domain:future', category: 'domain', status: 'future-status', digest: 'sha256:future' },
    ])

    expect(countInventoryStatuses(inventory)).toEqual({
      draft: 0, 'needs-review': 0, 'needs-process': 0, 'changes-requested': 0,
      published: 0, processed: 0, rejected: 0,
    })
  })
})
