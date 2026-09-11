import { describe, expect, it } from 'vitest'
import { CHURN_AXIS_LABEL, deliverySeries, hasChurn } from '../../../static/charts/trend-delivery.mjs'

const rows = [
  { featuresReleased: 18, churnLoc: 1234 },
  { featuresReleased: 0, churnLoc: null },
]

describe('deliverySeries', () => {
  it('always includes features-released on the ticket axis', () => {
    const withoutChurn = rows.map((row) => ({ ...row, churnLoc: null }))
    expect(hasChurn(withoutChurn)).toBe(false)
    expect(deliverySeries(withoutChurn, 'count')).toEqual([
      {
        key: 'features-released',
        label: 'Features released',
        values: [18, 0],
        dashed: false,
        tone: 'feat',
        axis: 'count',
      },
    ])
  })

  it('omits the code-churn series and churn axis when every churnLoc is null', () => {
    const withheld = [
      { featuresReleased: 31, churnLoc: null },
      { featuresReleased: 18, churnLoc: null },
    ]
    expect(hasChurn(withheld)).toBe(false)
    const series = deliverySeries(withheld, 'count')
    expect(series.map((item) => item.key)).toEqual(['features-released'])
    expect(series.some((item) => item.axis === 'churn')).toBe(false)
    expect(series.some((item) => item.key === 'code-churn')).toBe(false)
  })

  it('adds code-churn on the churn axis only when a value is present', () => {
    expect(hasChurn(rows)).toBe(true)
    expect(CHURN_AXIS_LABEL).toBe('churn (LOC)')
    const series = deliverySeries(rows, 'count')
    expect(series.map((item) => item.key)).toEqual(['features-released', 'code-churn'])
    expect(series[1]).toMatchObject({
      key: 'code-churn',
      axis: 'churn',
      values: [1234, null],
      dashed: true,
      tone: 'churn',
    })
  })

  it('keeps a withheld month as null and does not plot 0', () => {
    const mixed = [
      { featuresReleased: 31, churnLoc: 1234 },
      { featuresReleased: 18, churnLoc: null },
    ]
    const series = deliverySeries(mixed, 'count')
    expect(series.find((item) => item.key === 'code-churn')).toMatchObject({
      axis: 'churn',
      values: [1234, null],
    })
    expect(series.find((item) => item.key === 'code-churn').values).not.toContain(0)
  })
})
