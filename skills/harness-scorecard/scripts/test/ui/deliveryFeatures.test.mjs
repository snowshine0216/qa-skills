// The feature table's per-feature numbers (ui/deliveryFeatures.mjs, SPEC-feature-delivery §6): the same
// unit rules as the metrics. L1: a Rejected feature has no R1 units and no R2 number (it was not delivered).
import { describe, expect, it } from 'vitest'
import { deliveryFeatures } from '../../lib/ui/deliveryFeatures.mjs'
import { defectRow, deliveryRow } from '../metrics/delivery/deliveryFixtures.mjs'

const t = (from, to, at) => ({ from, to, at })

describe('deliveryFeatures: a Rejected feature (L1)', () => {
  it('its defects leave R1 (k 0, n 0) and its R2 is null, even after a Done', () => {
    const rejected = deliveryRow('BCIN-7006', {
      status: 'Rejected',
      transitions: [t('To Do', 'In Progress', '2026-10-01T00:00:00.000Z'), t('In Progress', 'Done', '2026-10-02T00:00:00.000Z'), t('Done', 'Rejected', '2026-10-03T00:00:00.000Z')],
    })
    const defect = defectRow('BCIN-7006', 'BCIN-3', { created: '2026-09-30T00:00:00.000Z', regression: 'Yes', joinedBy: 'parent' })
    const [line] = deliveryFeatures([rejected, defect], '26.12')
    expect(line).toMatchObject({ key: 'BCIN-7006', defects: 1, r1: { k: 0, n: 0 }, r2: null })
  })
})
