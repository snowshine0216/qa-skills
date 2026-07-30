import { Buffer } from 'node:buffer'
import { describe, expect, it } from 'vitest'
import {
  RAW_DIFF_PART_LIMIT_BYTES,
  buildRawDiffIndexRows,
  renderRawDiffIndex,
  splitPatch,
} from '../../lib/evidence/rawDiffSplit.mjs'

const bytes = (text) => Buffer.byteLength(text, 'utf8')
const reassemble = (parts) => parts.map((part) => part.text).join('')

const fileDiff = (name, body) => `diff --git a/${name} b/${name}
index 1111111..2222222 100644
--- a/${name}
+++ b/${name}
@@ -1,3 +1,3 @@
${body}
`

const hunk = (start, body) => `@@ -${start},3 +${start},3 @@
${body}
`

const filler = (label, lines) => Array.from({ length: lines }, (_, i) => `+${label}-${i}`).join('\n')

describe('splitPatch — the no-split cases', () => {
  it('returns one whole part when the patch fits under the limit', () => {
    const patch = fileDiff('a.ts', '+one\n-two')
    const parts = splitPatch(patch, { maxBytes: 1024 })
    expect(parts).toHaveLength(1)
    expect(parts[0]).toMatchObject({ index: 1, split: 'none', appliable: true, oversize: false })
    expect(parts[0].text).toBe(patch)
  })

  it('treats an empty patch as one empty part rather than zero parts', () => {
    const parts = splitPatch('', { maxBytes: 1024 })
    expect(parts).toHaveLength(1)
    expect(parts[0].text).toBe('')
    expect(parts[0].bytes).toBe(0)
  })

  it('never splits a single-file patch that is itself over the limit', () => {
    const patch = fileDiff('big.ts', filler('x', 400))
    const parts = splitPatch(patch, { maxBytes: 64 })
    expect(parts).toHaveLength(1)
    expect(parts[0]).toMatchObject({ split: 'none', oversize: true, appliable: true })
    expect(parts[0].reason).toMatch(/single file\+hunk/i)
    expect(parts[0].text).toBe(patch)
  })
})

describe('splitPatch — file boundaries are the preferred cut', () => {
  const multi = [
    fileDiff('a.ts', filler('a', 40)),
    fileDiff('b.ts', filler('b', 40)),
    fileDiff('c.ts', filler('c', 40)),
  ].join('')

  it('cuts at diff --git boundaries and marks every part appliable', () => {
    const parts = splitPatch(multi, { maxBytes: 600 })
    expect(parts.length).toBeGreaterThan(1)
    for (const part of parts) {
      expect(part.split).toBe('file_boundary')
      expect(part.appliable).toBe(true)
      expect(part.text.startsWith('diff --git ')).toBe(true)
    }
  })

  it('is byte-exact: concatenating the parts in index order reproduces the original', () => {
    const parts = splitPatch(multi, { maxBytes: 600 })
    expect(reassemble(parts)).toBe(multi)
    expect(parts.map((p) => p.index)).toEqual(parts.map((_, i) => i + 1))
    expect(parts.reduce((sum, p) => sum + p.bytes, 0)).toBe(bytes(multi))
  })

  it('keeps a trailing newline rather than swallowing it', () => {
    const parts = splitPatch(multi, { maxBytes: 600 })
    expect(reassemble(parts).endsWith('\n')).toBe(true)
  })

  it('emits no part over the limit unless that part is marked oversize', () => {
    const parts = splitPatch(multi, { maxBytes: 600 })
    for (const part of parts) {
      if (part.bytes > 600) expect(part.oversize).toBe(true)
      else expect(part.oversize).toBe(false)
    }
  })
})

describe('splitPatch — hunk boundaries are the fallback', () => {
  // ONE file whose own diff exceeds the limit, with several hunks inside it.
  const oneBigFile = `diff --git a/huge.ts b/huge.ts
index 1111111..2222222 100644
--- a/huge.ts
+++ b/huge.ts
${hunk(1, filler('h1', 30))}${hunk(50, filler('h2', 30))}${hunk(100, filler('h3', 30))}`

  it('falls back to @@ boundaries when no file boundary is available inside it', () => {
    const parts = splitPatch(oneBigFile, { maxBytes: 400 })
    expect(parts.length).toBeGreaterThan(1)
    expect(parts.some((part) => part.split === 'hunk_boundary')).toBe(true)
  })

  it('marks every hunk-split part as not independently appliable', () => {
    const parts = splitPatch(oneBigFile, { maxBytes: 400 })
    for (const part of parts.filter((p) => p.split === 'hunk_boundary')) {
      expect(part.appliable).toBe(false)
      expect(part.reason).toMatch(/hunk boundary/i)
    }
  })

  it('is byte-exact across a hunk split too', () => {
    const parts = splitPatch(oneBigFile, { maxBytes: 400 })
    expect(reassemble(parts)).toBe(oneBigFile)
  })

  it('keeps the file header with the first part so the part names its file', () => {
    const parts = splitPatch(oneBigFile, { maxBytes: 400 })
    expect(parts[0].text.startsWith('diff --git a/huge.ts')).toBe(true)
  })
})

describe('splitPatch — a single oversize hunk is written whole', () => {
  const oversizeHunk = `diff --git a/vendor.min.js b/vendor.min.js
index 1111111..2222222 100644
--- a/vendor.min.js
+++ b/vendor.min.js
${hunk(1, filler('v', 500))}`

  it('never cuts mid-hunk, and says so', () => {
    const parts = splitPatch(oversizeHunk, { maxBytes: 128 })
    expect(parts).toHaveLength(1)
    expect(parts[0]).toMatchObject({ split: 'none', oversize: true })
    expect(reassemble(parts)).toBe(oversizeHunk)
  })

  it('marks the oversize part in a mixed patch and still reassembles exactly', () => {
    const mixed = `${fileDiff('small.ts', '+ok')}${oversizeHunk}`
    const parts = splitPatch(mixed, { maxBytes: 400 })
    expect(reassemble(parts)).toBe(mixed)
    const over = parts.filter((part) => part.bytes > 400)
    expect(over.length).toBeGreaterThan(0)
    for (const part of over) expect(part.oversize).toBe(true)
  })
})

describe('splitPatch — purity and defaults', () => {
  it('defaults to the 2 MB limit', () => {
    expect(RAW_DIFF_PART_LIMIT_BYTES).toBe(2 * 1024 * 1024)
    const patch = fileDiff('a.ts', '+one')
    expect(splitPatch(patch)).toHaveLength(1)
  })

  it('is deterministic', () => {
    const patch = [fileDiff('a.ts', filler('a', 40)), fileDiff('b.ts', filler('b', 40))].join('')
    expect(JSON.stringify(splitPatch(patch, { maxBytes: 300 })))
      .toBe(JSON.stringify(splitPatch(patch, { maxBytes: 300 })))
  })

  it('coerces a non-string patch to an empty one rather than throwing', () => {
    expect(() => splitPatch(undefined)).not.toThrow()
    expect(splitPatch(null)[0].text).toBe('')
  })
})

describe('buildRawDiffIndexRows — change -> patch -> traceability row', () => {
  const change = {
    changeId: 'PR-23871',
    source: 'pull_request',
    url: 'https://github.com/acme/web-dossier/pull/23871',
    traceabilityRow: 'PR-23871',
  }

  it('names one file per part, numbered when there is more than one', () => {
    const parts = splitPatch([fileDiff('a.ts', filler('a', 40)), fileDiff('b.ts', filler('b', 40))].join(''), { maxBytes: 300 })
    const rows = buildRawDiffIndexRows([{ change, parts }])
    expect(rows).toHaveLength(parts.length)
    expect(rows.map((row) => row.file)).toEqual(parts.map((_, i) => `PR-23871.part0${i + 1}.patch`))
    expect(rows.every((row) => row.change_id === 'PR-23871')).toBe(true)
  })

  it('uses the unsuffixed name for a single-part change', () => {
    const parts = splitPatch(fileDiff('a.ts', '+one'), { maxBytes: 4096 })
    const rows = buildRawDiffIndexRows([{ change, parts }])
    expect(rows).toEqual([expect.objectContaining({
      file: 'PR-23871.patch', split: 'none', appliable: true, oversize: false, part: 1, parts: 1,
    })])
  })

  it('carries the total byte count so the reader can verify a reassembly', () => {
    const patch = [fileDiff('a.ts', filler('a', 40)), fileDiff('b.ts', filler('b', 40))].join('')
    const rows = buildRawDiffIndexRows([{ change, parts: splitPatch(patch, { maxBytes: 300 }) }])
    expect(rows[0].total_bytes).toBe(bytes(patch))
    expect(rows.every((row) => row.total_bytes === bytes(patch))).toBe(true)
  })
})

describe('renderRawDiffIndex — the operator-facing map', () => {
  it('renders a table with a row per patch file', () => {
    const parts = splitPatch(fileDiff('a.ts', '+one'), { maxBytes: 4096 })
    const text = renderRawDiffIndex('BCIN-8194', buildRawDiffIndexRows([
      { change: { changeId: 'PR-1', source: 'pull_request', url: 'u', traceabilityRow: 'PR-1' }, parts },
    ]))
    expect(text).toContain('# Raw Diff Index: BCIN-8194')
    expect(text).toContain('| change_id | source | file | part | parts | bytes | total_bytes | split | appliable | oversize | traceability_row |')
    expect(text).toContain('| PR-1 | pull_request | PR-1.patch |')
  })

  it('states plainly that nothing was captured rather than rendering an empty table', () => {
    const text = renderRawDiffIndex('BCIN-8194', [])
    expect(text).toContain('_no raw diffs captured_')
  })
})
