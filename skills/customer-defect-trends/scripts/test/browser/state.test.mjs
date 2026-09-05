import { describe, expect, it } from 'vitest'
import {
  closeDrawer, initialState, openBucket, withDrawerView,
} from '../../../static/state.mjs'

const click = { kind: 'volume', defectRelease: 'Never' }
const rows = [{ key: 'BCFR-C0001' }]
const customers = [{ slug: 'acme fixture co', label: 'Acme Fixture Co', count: 1 }]

describe('manager drawer state', () => {
  it('starts with customer ranking collapsed', () => {
    expect(initialState().expanded).toMatchObject({
      deliverySurface: false,
      capability: false,
      customer: false,
    })
    expect(initialState().drawer.view).toBe('keys')
  })

  it('stores bucket customers and resets the view to keys', () => {
    const open = openBucket(initialState(), click, rows, customers, 'index-missing')
    expect(open.drawer).toMatchObject({
      open: true,
      click,
      rows,
      customers,
      reason: 'index-missing',
      issue: null,
      view: 'keys',
    })
    const switched = withDrawerView(open, 'customers')
    expect(switched.drawer.view).toBe('customers')
    const reopened = openBucket(switched, click, rows, customers)
    expect(reopened.drawer.view).toBe('keys')
    expect(closeDrawer(reopened).drawer).toMatchObject({
      open: false,
      customers: [],
      view: 'keys',
      issue: null,
    })
  })
})
