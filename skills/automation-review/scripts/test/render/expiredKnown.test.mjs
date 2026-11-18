import { describe, it, expect } from 'vitest'
import { renderExpiredKnown } from '../../lib/render/expiredKnown.mjs'

describe('renderExpiredKnown', () => {
  it('renders nothing when no entry expired', () => {
    expect(renderExpiredKnown([])).toBe('')
    expect(renderExpiredKnown(undefined)).toBe('')
  })

  it('lists id, reviewBy and the escaped note in one muted paragraph', () => {
    const html = renderExpiredKnown([
      { id: 'K-0002', note: 'Old & stale <b>', reviewBy: '2026-11-10' },
      { id: 'K-0005', note: 'Pagination toggle accepted', reviewBy: '2026-11-15' },
    ])
    expect(html).toBe('<p class="muted"><b>Expired known issues.</b> K-0002 (review by 2026-11-10): Old &amp; stale &lt;b&gt;; ' +
      'K-0005 (review by 2026-11-15): Pagination toggle accepted</p>')
  })
})
