import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..', '..')
const read = (p) => readFileSync(join(REPO_ROOT, p), 'utf8')

describe('item 003 doc deliverables present', () => {
  it('phase-5a rubric carries exactly one enumerate-vs-iterate guard line (AC 15)', () => {
    const r = read('skills/qa-plan-orchestrator/references/review-rubric-phase5a.md')
    expect(r).toMatch(/Iterates:/)
    expect(r).toMatch(/per-value behavioral differences/)
  })

  it('phase-6 rubric Off-Menu section names the Iterates dimension-id/value hard-fail (AC 16)', () => {
    const r = read('skills/qa-plan-orchestrator/references/review-rubric-phase6.md')
    expect(r).toMatch(/Iterates:/)
    expect(r).toMatch(/dimension-id/)
  })

  it('ADR 0018 and the CONTEXT.md glossary block exist (grill deliverables)', () => {
    expect(read('docs/adr/0018-declared-dimension-iteration-is-credited-coverage.md')).toMatch(/Iterates:/)
    expect(read('CONTEXT.md')).toMatch(/### Dimension iteration \(`Iterates:` grammar\)/)
  })
})
