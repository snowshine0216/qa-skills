import { describe, expect, it } from 'vitest'
import {
  measureChangeSpread,
  measureDeliveredChurn,
  measureDevelopmentChurn,
  measureRepeatedModification,
} from '../../lib/delivery/churn.mjs'

const file = (fields) => ({
  language: 'javascript',
  renamedFrom: null,
  isMerge: false,
  added: 0,
  deleted: 0,
  loc: 0,
  ...fields,
})

describe('measureDeliveredChurn', () => {
  it('QNT-09 merge, rename, generated, and vendor are excluded; zero baseline relative churn is null', () => {
    const measured = measureDeliveredChurn({
      predecessor: [
        file({ path: 'src/a.js', kind: 'source', loc: 100 }),
        file({ path: 'src/old-b.js', kind: 'source', loc: 80 }),
        file({ path: 'gen/out.js', kind: 'generated', loc: 500 }),
        file({ path: 'vendor/lib.js', kind: 'vendor', loc: 200 }),
        file({ path: 'assets/logo.png', kind: 'binary', loc: 0 }),
      ],
      delivered: [
        file({ path: 'src/a.js', kind: 'source', loc: 110, added: 12, deleted: 2 }),
        file({
          path: 'src/b.js',
          kind: 'source',
          renamedFrom: 'src/old-b.js',
          loc: 82,
          added: 3,
          deleted: 1,
        }),
        file({ path: 'src/c.js', kind: 'source', isMerge: true, loc: 50, added: 50, deleted: 0 }),
        file({ path: 'gen/out.js', kind: 'generated', loc: 510, added: 10, deleted: 0 }),
        file({ path: 'vendor/lib.js', kind: 'vendor', loc: 200, added: 4, deleted: 0 }),
        file({ path: 'assets/logo.png', kind: 'binary', loc: 0, added: 0, deleted: 0 }),
      ],
    })

    expect(measured.added).toBe(15)
    expect(measured.deleted).toBe(3)
    expect(measured.churn).toBe(18)
    expect(measured.relative).toBe(0.1)
    expect(measured.category).toBe('existing')
    expect(measured.relative).not.toBe(Infinity)

    const newborn = measureDeliveredChurn({
      predecessor: [
        file({ path: 'gen/out.js', kind: 'generated', loc: 500 }),
        file({ path: 'vendor/lib.js', kind: 'vendor', loc: 200 }),
      ],
      delivered: [
        file({ path: 'src/new.js', kind: 'source', loc: 20, added: 20, deleted: 0 }),
      ],
    })
    expect(newborn.relative).toBeNull()
    expect(newborn.category).toBe('new-component')
    expect(newborn.churn).toBe(20)
    expect(newborn.relative).not.toBe(Infinity)
  })
})

describe('measureDevelopmentChurn QNT-09', () => {
  it('QNT-09 sums canonical development churn without merges or generated files and does not add delivered churn', () => {
    const changes = Object.freeze([
      Object.freeze({
        canonicalId: 'chg-1',
        files: Object.freeze([
          Object.freeze(file({ path: 'src/a.js', kind: 'source', added: 12, deleted: 2 })),
          Object.freeze(file({ path: 'gen/out.js', kind: 'generated', added: 40, deleted: 0 })),
        ]),
      }),
      Object.freeze({
        canonicalId: 'chg-1',
        files: Object.freeze([
          Object.freeze(file({ path: 'src/a.js', kind: 'source', added: 12, deleted: 2 })),
        ]),
      }),
      Object.freeze({
        canonicalId: 'chg-2',
        files: Object.freeze([
          Object.freeze(file({ path: 'src/b.js', kind: 'source', added: 5, deleted: 1 })),
          Object.freeze(file({ path: 'vendor/lib.js', kind: 'vendor', added: 9, deleted: 0 })),
        ]),
      }),
      Object.freeze({
        canonicalId: 'chg-merge',
        isMerge: true,
        files: Object.freeze([
          Object.freeze(file({ path: 'src/c.js', kind: 'source', isMerge: true, added: 50, deleted: 0 })),
        ]),
      }),
    ])
    const delivered = measureDeliveredChurn({
      predecessor: [file({ path: 'src/a.js', kind: 'source', loc: 100 })],
      delivered: [file({ path: 'src/a.js', kind: 'source', loc: 110, added: 12, deleted: 2 })],
    })
    const development = measureDevelopmentChurn({ changes })
    expect(development.added).toBe(17)
    expect(development.deleted).toBe(3)
    expect(development.churn).toBe(20)
    expect(development).not.toHaveProperty('deliveredChurn')
    expect(development.churn + delivered.churn).not.toBe(development.churn)
    expect(development.churn).not.toBe(development.churn + delivered.churn)
  })
})

describe('measureChangeSpread QNT-09', () => {
  it('QNT-09 counts distinct files, components, and contracts', () => {
    const spread = measureChangeSpread({
      files: Object.freeze(['src/a.js', 'src/b.js', 'src/a.js', Object.freeze({ path: 'src/c.js' })]),
      components: Object.freeze(['Library', 'Library', Object.freeze({ id: 'Web' })]),
      contracts: Object.freeze([Object.freeze({ id: 'report-api' }), 'report-api', 'filter-api']),
    })
    expect(spread).toEqual({ fileCount: 3, componentCount: 2, contractCount: 2 })
  })
})

describe('measureRepeatedModification QNT-09', () => {
  it('QNT-09 reports files with at least two canonical changes over eligible changed files', () => {
    const files = Object.freeze([
      Object.freeze(file({ path: 'src/a.js', kind: 'source' })),
      Object.freeze(file({ path: 'src/b.js', kind: 'source' })),
      Object.freeze(file({ path: 'src/c.js', kind: 'source' })),
      Object.freeze(file({ path: 'gen/out.js', kind: 'generated' })),
      Object.freeze(file({ path: 'vendor/lib.js', kind: 'vendor' })),
    ])
    const measured = measureRepeatedModification({
      files,
      canonicalChangeIdsByFile: Object.freeze({
        'src/a.js': Object.freeze(['c1', 'c2']),
        'src/b.js': Object.freeze(['c1']),
        'src/c.js': Object.freeze(['c3', 'c3']),
        'gen/out.js': Object.freeze(['c1', 'c2', 'c3']),
      }),
    })
    expect(measured.threshold).toBe(2)
    expect(measured.repeatedCount).toBe(1)
    expect(measured.eligibleCount).toBe(3)
    expect(measured.share).toBe(1 / 3)
  })
})

