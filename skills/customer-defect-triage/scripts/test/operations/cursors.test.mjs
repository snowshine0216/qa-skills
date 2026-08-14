import { describe, expect, it } from 'vitest'
import { advanceDeliveryCursor, advanceSourceCursor } from '../../lib/operations/cursors.mjs'

describe('source and delivery cursors', () => {
  it('does not advance the source cursor before a durable source or journal write', () => {
    const cursor = { watermark: 'src-0' }
    expect(advanceSourceCursor({ cursor, write: { cursor: { watermark: 'src-1' } } }))
      .toEqual(cursor)
    expect(advanceSourceCursor({
      cursor, write: { durable: false, cursor: { watermark: 'src-1' } },
    })).toEqual(cursor)
    expect(advanceSourceCursor({
      cursor, write: { durable: true, cursor: { watermark: 'src-1' } },
    })).toEqual({ watermark: 'src-1' })
  })

  it('keeps the delivery cursor independent of the source cursor', () => {
    const source = advanceSourceCursor({
      cursor: { watermark: 'src-0' },
      write: { durable: true, cursor: { watermark: 'src-9' } },
    })
    const delivery = advanceDeliveryCursor({
      cursor: { watermark: 'del-0' },
      receipt: { durable: true, cursor: { watermark: 'del-3' } },
    })
    expect(source.watermark).toBe('src-9')
    expect(delivery.watermark).toBe('del-3')
    expect(advanceDeliveryCursor({
      cursor: delivery, receipt: { durable: false, cursor: { watermark: 'del-4' } },
    })).toEqual(delivery)
  })
})
