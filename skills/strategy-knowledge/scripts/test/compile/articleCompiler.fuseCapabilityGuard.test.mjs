// Item 3.6 (ADR 0025 incident note) — the fused-write boundary.
// writeFusedArticle is the LAST line of defense: even if every upstream selector
// (mergeDetector, cmd-fuse duplicate-list, promote candidate selector) somehow let a
// capability-matrix-tagged article through — e.g. via a forged or stale manifest
// naming it directly in `_target` or `_archives` — this boundary independently
// rereads the target and every sourcesToArchive entry from disk (never trusting
// caller-supplied tags) and refuses before any write or archive happens. Commit
// d65b4497 proved the cost of skipping this: a hand-curated article silently
// absorbed three unrelated feature narratives and got flipped to status: reviewed.
import { describe, it, expect } from 'vitest'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync, rmSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { writeFusedArticle } from '../../lib/compile/articleCompiler.mjs'

const CAPABILITY_ARTICLE = `---
title: Capability Matrix — Advanced Sort
type: domain
tags: [capability-matrix, advanced-sort, report, metric-editor]
source: legacy-capability-research/advanced-sort
created_at: 2026-07-13T00:00:00.000Z
updated_at: 2026-07-13T00:00:00.000Z
status: draft
---

Legacy capability matrix, scoped-trusted for enumeration only.

## Capability matrix

\`\`\`
id: grid-metric-position
values: top | bottom
axes: -
source: KB236004
\`\`\`
`

function capabilityArticle({ status = 'draft' } = {}) {
  return CAPABILITY_ARTICLE.replace('status: draft', `status: ${status}`)
}

function seed(dir, { capabilityStatus = 'draft' } = {}) {
  mkdirSync(join(dir, 'domain'), { recursive: true })
  mkdirSync(join(dir, 'operational'), { recursive: true })
  writeFileSync(join(dir, 'domain', 'capability-matrix-advanced-sort.md'), capabilityArticle({ status: capabilityStatus }))
  writeFileSync(join(dir, 'operational', 'ordinary-target.md'),
    `---\ntitle: Ordinary\ntype: operational\ntags: [banner]\nsource: qa/ordinary\ncreated_at: 2026-04-18T00:00:00Z\nupdated_at: 2026-04-18T00:00:00Z\nstatus: reviewed\n---\n\nOrdinary body.\n`)
}

const fusedOutput = `---\ntitle: Fused\ntype: operational\ntags: [banner, schedule]\nsource: qa/ordinary\ncreated_at: 2026-04-18T00:00:00Z\nupdated_at: 2026-04-20T00:00:00Z\nstatus: reviewed\n---\n\nFused body.\n## Key Facts\n- merged\n`

function tmp() { return mkdtempSync(join(tmpdir(), 'fuse-cap-guard-')) }

describe('writeFusedArticle capability-matrix fusion guard', () => {
  it('refuses when the target itself is capability-matrix-tagged (reviewed) and leaves its bytes unchanged', async () => {
    const dir = tmp()
    seed(dir, { capabilityStatus: 'reviewed' })
    const before = readFileSync(join(dir, 'domain', 'capability-matrix-advanced-sort.md'), 'utf8')

    const result = await writeFusedArticle({
      knowledgeDir: dir,
      target: { slug: 'capability-matrix-advanced-sort', type: 'domain' },
      fusedLlmOutput: fusedOutput,
      sourcesToArchive: [],
    })

    expect(result.error).toMatch(/^FUSE_CAPABILITY_MATRIX_FORBIDDEN:/)
    const after = readFileSync(join(dir, 'domain', 'capability-matrix-advanced-sort.md'), 'utf8')
    expect(after).toBe(before)
    expect(after).toContain('## Capability matrix')
    rmSync(dir, { recursive: true, force: true })
  })

  it('refuses when the target itself is capability-matrix-tagged (draft) — never fused, archived, nor flipped', async () => {
    const dir = tmp()
    seed(dir, { capabilityStatus: 'draft' })
    const before = readFileSync(join(dir, 'domain', 'capability-matrix-advanced-sort.md'), 'utf8')

    const result = await writeFusedArticle({
      knowledgeDir: dir,
      target: { slug: 'capability-matrix-advanced-sort', type: 'domain' },
      fusedLlmOutput: fusedOutput,
      sourcesToArchive: [],
      status: 'reviewed', // simulates the exact promote call that caused the incident
    })

    expect(result.error).toMatch(/^FUSE_CAPABILITY_MATRIX_FORBIDDEN:/)
    const after = readFileSync(join(dir, 'domain', 'capability-matrix-advanced-sort.md'), 'utf8')
    expect(after).toBe(before)
    expect(after).toContain('status: draft')
    rmSync(dir, { recursive: true, force: true })
  })

  it('a forged manifest naming the capability article in sourcesToArchive fails before ANY write — target also left untouched', async () => {
    const dir = tmp()
    seed(dir, { capabilityStatus: 'draft' })
    const capBefore = readFileSync(join(dir, 'domain', 'capability-matrix-advanced-sort.md'), 'utf8')
    const targetBefore = readFileSync(join(dir, 'operational', 'ordinary-target.md'), 'utf8')

    const result = await writeFusedArticle({
      knowledgeDir: dir,
      target: { slug: 'ordinary-target', type: 'operational' },
      fusedLlmOutput: fusedOutput,
      // forged/stale manifest: an ordinary fuse round dragged the capability article
      // into its archive list (this is exactly the shape a corrupted spawn_manifest_fuse.json
      // or spawn_manifest_promote.json could take).
      sourcesToArchive: [{ slug: 'capability-matrix-advanced-sort', type: 'domain' }],
    })

    expect(result.error).toMatch(/^FUSE_CAPABILITY_MATRIX_FORBIDDEN:/)
    // Neither file was touched: not the capability article (not archived), and
    // not even the ordinary target (no write happened at all before the refusal).
    expect(readFileSync(join(dir, 'domain', 'capability-matrix-advanced-sort.md'), 'utf8')).toBe(capBefore)
    expect(readFileSync(join(dir, 'operational', 'ordinary-target.md'), 'utf8')).toBe(targetBefore)
    expect(existsSync(join(dir, 'operational', 'ordinary-target.md.tmp'))).toBe(false)
    rmSync(dir, { recursive: true, force: true })
  })

  it('the machine block (## Capability matrix) survives a blocked target attempt byte-for-byte', async () => {
    const dir = tmp()
    seed(dir, { capabilityStatus: 'draft' })
    const before = readFileSync(join(dir, 'domain', 'capability-matrix-advanced-sort.md'), 'utf8')
    const machineBlockBefore = before.slice(before.indexOf('## Capability matrix'))

    await writeFusedArticle({
      knowledgeDir: dir,
      target: { slug: 'capability-matrix-advanced-sort', type: 'domain' },
      fusedLlmOutput: fusedOutput,
      sourcesToArchive: [],
    })

    const after = readFileSync(join(dir, 'domain', 'capability-matrix-advanced-sort.md'), 'utf8')
    const machineBlockAfter = after.slice(after.indexOf('## Capability matrix'))
    expect(machineBlockAfter).toBe(machineBlockBefore)
    rmSync(dir, { recursive: true, force: true })
  })

  it('does not block ordinary fuses between two non-capability articles (no regression)', async () => {
    const dir = tmp()
    seed(dir)
    const result = await writeFusedArticle({
      knowledgeDir: dir,
      target: { slug: 'ordinary-target', type: 'operational' },
      fusedLlmOutput: fusedOutput,
      sourcesToArchive: [],
    })
    expect(result.error).toBeUndefined()
    expect(existsSync(result.articlePath)).toBe(true)
    rmSync(dir, { recursive: true, force: true })
  })
})
