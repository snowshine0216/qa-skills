// #965: large-layer fan-out to qa-outline-section-drafter, through the spawn
// manifest seam (TEST_SPAWN_OUTPUT_MODE=materialize) in real temp run dirs.
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest'
import { createHash } from 'node:crypto'
import { mkdtempSync, rmSync, mkdirSync, writeFileSync, readFileSync, existsSync, unlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { buildOutlineMarkdown } from '../../lib/outline/outlineMarkdown.mjs'
import { planOutlineFanOut, stitchOutlineParts } from '../../lib/outline/outlineFanOut.mjs'
import { outlineLockProblems } from '../../lib/outline/outlineLock.mjs'
import { ensureOutlineParts, partPath, partsDir } from '../../lib/generator/v5OutlineFanOut.mjs'
import { OrchestratorSpawnSignal } from '../../lib/spawnAgents.mjs'
import { cleanProposal } from './fixtures.mjs'

const subs = (layer, n) => Array.from({ length: n }, (_, i) => ({ layer, title: `${layer} sub ${i + 1}`, intent: 'i', evidence: [] }))
const outlineWith = (extra) => buildOutlineMarkdown({
  featureId: 'F-1', evidence: [],
  proposal: cleanProposal({ subcategories: [{ layer: 'EndToEnd', title: 'Journey', intent: 'j', evidence: [] }, ...extra] }),
})
const part = (title) => `        * <P1> ${title} scenario\n            - do it\n                - it works\n`

const dirs = []
beforeEach(() => vi.stubEnv('TEST_SPAWN_OUTPUT_MODE', 'materialize'))
afterEach(() => { vi.unstubAllEnvs(); while (dirs.length) rmSync(dirs.pop(), { recursive: true, force: true }) })

function seed(outline) {
  const runDir = mkdtempSync(join(tmpdir(), 'outline-fanout-'))
  dirs.push(runDir)
  mkdirSync(join(runDir, 'context'), { recursive: true })
  writeFileSync(join(runDir, 'plan_outline.md'), outline)
  writeFileSync(join(runDir, 'task.json'), JSON.stringify({ feature_id: 'F-1', generator: 'simplified', plan_outline: { path: join(runDir, 'plan_outline.md'), sha256: createHash('sha256').update(outline).digest('hex') } }))
  writeFileSync(join(runDir, 'run.json'), '{}')
  return runDir
}
const manifestRequests = (runDir) => JSON.parse(readFileSync(join(partsDir(runDir), '.orch-phase_v5_draft-parts-manifest.json'), 'utf8')).requests
const writeAllParts = (runDir, outline) => {
  for (const p of planOutlineFanOut(outline)) {
    mkdirSync(join(partPath(runDir, p), '..'), { recursive: true })
    writeFileSync(partPath(runDir, p), part(p.title))
  }
}

describe('fan-out threshold', () => {
  it('emits one manifest with 11 qa-outline-section-drafter requests for 11 Core Functional Flows subcategories', async () => {
    const runDir = seed(outlineWith(subs('Core Functional Flows', 11)))
    await expect(ensureOutlineParts({ runDir })).rejects.toBeInstanceOf(OrchestratorSpawnSignal)
    const requests = manifestRequests(runDir)
    expect(requests).toHaveLength(11)
    expect(JSON.stringify(requests)).toContain('qa-outline-section-drafter')
  })
  it('emits none with 10 and leaves the single drafter in charge', async () => {
    const runDir = seed(outlineWith(subs('Core Functional Flows', 10)))
    await expect(ensureOutlineParts({ runDir })).resolves.toEqual([])
    expect(existsSync(partsDir(runDir))).toBe(false)
  })
  it('splits X-Func over 10 the same way and never splits another layer', () => {
    const parts = planOutlineFanOut(outlineWith([...subs('X-Func', 11), ...subs('Security', 12)]))
    expect(parts).toHaveLength(11)
    expect(new Set(parts.map((p) => p.layer))).toEqual(new Set(['X-Func']))
  })
})

describe('stitching and resume', () => {
  it('stitches every part in outline order, the tree equals the outline, and orchestrator scenarios there are replaced', async () => {
    const outline = outlineWith(subs('Core Functional Flows', 11))
    const runDir = seed(outline)
    writeAllParts(runDir, outline)
    const parts = await ensureOutlineParts({ runDir })
    expect(parts).toHaveLength(11)
    const orchestrator = outline.split('## Shared setups')[0]
      .replace(/^ {8}- (Intent|Evidence|Setup):.*\n/gm, '')
      .replace('    - Core Functional Flows sub 1\n', '    - Core Functional Flows sub 1\n        * <P1> orchestrator wrote this\n            - x\n')
    const stitched = stitchOutlineParts(orchestrator, parts)
    expect(stitched).not.toContain('orchestrator wrote this')
    const order = parts.map((p) => stitched.indexOf(`${p.title} scenario`))
    expect(order).toEqual([...order].sort((a, b) => a - b))
    expect(outlineLockProblems(stitched, outline)).toEqual([])
  })

  it('redispatches exactly the 2 missing parts on --resume', async () => {
    const outline = outlineWith(subs('Core Functional Flows', 11))
    const runDir = seed(outline)
    writeAllParts(runDir, outline)
    const [a, , b] = planOutlineFanOut(outline)
    unlinkSync(partPath(runDir, a))
    unlinkSync(partPath(runDir, b))
    await expect(ensureOutlineParts({ runDir })).rejects.toBeInstanceOf(OrchestratorSpawnSignal)
    expect(manifestRequests(runDir).map((r) => r.dispatch.args.output_file)).toEqual([partPath(runDir, a), partPath(runDir, b)])
  })

  it('retries a failed part once alone, then halts as a stall on the identical failure', async () => {
    const outline = outlineWith(subs('Core Functional Flows', 11))
    const runDir = seed(outline)
    writeAllParts(runDir, outline)
    const [bad] = planOutlineFanOut(outline)
    writeFileSync(partPath(runDir, bad), '- not a scenario\n')
    await expect(ensureOutlineParts({ runDir })).rejects.toBeInstanceOf(OrchestratorSpawnSignal)
    expect(manifestRequests(runDir).map((r) => r.dispatch.args.output_file)).toEqual([partPath(runDir, bad)])
    writeFileSync(partPath(runDir, bad), '- not a scenario\n')
    await expect(ensureOutlineParts({ runDir })).rejects.toThrow(/HALT_STALL[\s\S]*OUTLINE_PART_INVALID/)
  })
})
