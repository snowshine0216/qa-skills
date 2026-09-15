import { afterEach, describe, expect, it, vi } from 'vitest'
import { openTestMatrix } from '../../../../static/test-evidence/events.mjs'
import { renderTestMatrix } from '../../../../static/test-evidence/matrix.mjs'

afterEach(() => {
  vi.unstubAllGlobals()
})

function ctxOf(initial) {
  let current = initial
  const paints = []
  return {
    paints,
    getState: () => current,
    setState: (next) => { current = next },
    paint: () => { paints.push(renderTestMatrix(current.testMatrix)) },
  }
}

describe('openTestMatrix', () => {
  it('failed fetch still leaves a visible matrix root', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => {
      throw new Error('matrix read failed')
    }))
    const ctx = ctxOf({
      testMatrix: { generation: 0, matrix: null, context: null, requestedContext: null },
    })
    await openTestMatrix(ctx, { getAttribute: () => '25.11' })
    const html = ctx.paints.at(-1)
    expect(html).toMatch(/data-test-matrix/)
    expect(html).toMatch(/data-unavailable-reason/)
    expect(html).toMatch(/matrix read failed/)
  })
})
