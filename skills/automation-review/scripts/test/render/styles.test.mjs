import { describe, it, expect } from 'vitest'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { STYLES } from '../../lib/render/styles.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const REF = join(process.env.HOME ?? '', 'Work/qa-runs/review-html/afternoon-review-2026-10-26-ref.html')
const COMMITTED = readFileSync(join(HERE, 'fixtures/ref-style.css'), 'utf8')

const refStyle = () => /<style>([\s\S]*?)<\/style>/.exec(readFileSync(REF, 'utf8'))[1]

describe('styles.css', () => {
  it('is the ref <style> block verbatim (the ref page when present, else the committed copy)', () => {
    const expected = existsSync(REF) ? refStyle() : COMMITTED
    expect(STYLES).toBe(expected)
  })

  it.runIf(existsSync(REF))('the committed copy matches the ref page', () => {
    expect(COMMITTED).toBe(refStyle())
  })
})
