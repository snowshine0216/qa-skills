// #964: the outline lock — pure tree comparison + the v5 draft/refactor
// boundary with materialized drafts in a real temp run dir.
import { describe, it, expect, afterEach } from 'vitest'
import { createHash } from 'node:crypto'
import { mkdtempSync, rmSync, mkdirSync, writeFileSync, readFileSync, existsSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { buildOutlineMarkdown } from '../../lib/outline/outlineMarkdown.mjs'
import { outlineLockProblems, assertOutlineLock } from '../../lib/outline/outlineLock.mjs'
import { enforceV5OutlineLock } from '../../lib/generator/v5OutlineLock.mjs'
import { OrchestratorSpawnSignal } from '../../lib/spawnAgents.mjs'
import { EVIDENCE, cleanProposal } from './fixtures.mjs'

const OUTLINE = buildOutlineMarkdown({ featureId: 'F-1', evidence: EVIDENCE, proposal: cleanProposal() })
// A draft = the outline tree with scenarios under each subcategory.
const draftFrom = (outline) => outline.split('## Shared setups')[0]
  .replace(/^( {4}- (?!Not applicable).*)$/gm, '$1\n        * <P1> scenario\n            - step\n                - result')
  .replace(/^ {8}- (Intent|Evidence|Setup):.*\n/gm, '')
const DRAFT = draftFrom(OUTLINE)
const codes = (content) => outlineLockProblems(content, OUTLINE).map((p) => p.code)

describe('outline lock tree comparison (pure)', () => {
  it('accepts a draft whose tree equals the outline, ignoring injected notices', () => {
    expect(codes(DRAFT)).toEqual([])
    const noticed = DRAFT.replace('- Out of Scope / Assumptions\n', '- Out of Scope / Assumptions\n    - Residual review findings (phase 5b): Checkpoint 7 recurred.\n')
    expect(codes(noticed)).toEqual([])
  })
  it('refuses an extra layer such as a second Core Functional Flows after the last layer', () => {
    expect(codes(`${DRAFT}\n- Core Functional Flows\n    - Grid filtering\n`)).toContain('outline_layer_order')
  })
  it('refuses an added or renamed subcategory', () => {
    expect(codes(DRAFT.replace('    - Grid filtering\n', '    - Grid filtering\n    - Added sub\n'))).toContain('outline_extra_subcategory')
    expect(codes(DRAFT.replace('    - Grid filtering\n', '    - Grid filters\n'))).toEqual(expect.arrayContaining(['outline_extra_subcategory', 'outline_missing_subcategory']))
  })
})

const dirs = []
afterEach(() => { while (dirs.length) rmSync(dirs.pop(), { recursive: true, force: true }) })

function seedLockedRun(action) {
  const runDir = mkdtempSync(join(tmpdir(), 'outline-lock-'))
  dirs.push(runDir)
  mkdirSync(join(runDir, 'context'), { recursive: true })
  const outlinePath = join(runDir, 'plan_outline.md')
  writeFileSync(outlinePath, OUTLINE)
  const output = join(runDir, action === 'draft' ? 'qa_plan_final.md' : 'qa_plan_refactored.md')
  const prompt = join(runDir, `${action}_prompt.md`)
  writeFileSync(prompt, `Write the ${action}.\n`)
  writeFileSync(join(runDir, 'task.json'), JSON.stringify({
    feature_id: 'F-1', generator: 'simplified',
    plan_outline: { path: outlinePath, sha256: createHash('sha256').update(OUTLINE).digest('hex') },
    pending_action: { action, output_path: output, prompt_path: prompt },
  }))
  writeFileSync(join(runDir, 'run.json'), '{}')
  return { runDir, output, prompt }
}

describe('outline lock at the v5 boundary', () => {
  it('lets a matching draft proceed', async () => {
    const { runDir, output } = seedLockedRun('draft')
    writeFileSync(output, DRAFT)
    await expect(enforceV5OutlineLock({ runDir, action: 'draft' })).resolves.toBeUndefined()
  })

  it('redrafts exactly once on a mismatch, then halts as a stall on the identical mismatch', async () => {
    const { runDir, output, prompt } = seedLockedRun('draft')
    const bad = DRAFT.replace('    - Grid filtering\n', '    - Grid filters\n')
    writeFileSync(output, bad)
    await expect(enforceV5OutlineLock({ runDir, action: 'draft' })).rejects.toBeInstanceOf(OrchestratorSpawnSignal)
    expect(existsSync(output)).toBe(false)
    expect(readdirSync(runDir).some((name) => name.startsWith('qa_plan_final.md.outline-mismatch-'))).toBe(true)
    expect(readFileSync(prompt, 'utf8')).toContain('Outline lock:')
    writeFileSync(output, bad)
    await expect(enforceV5OutlineLock({ runDir, action: 'draft' })).rejects.toThrow(/HALT_STALL[\s\S]*PLAN_TREE_OUTLINE_MISMATCH/)
  })

  it('refuses a refactor that changes the tree and keeps the previous draft', async () => {
    const { runDir, output } = seedLockedRun('refactor')
    writeFileSync(output, `${DRAFT}\n- Core Functional Flows\n    - again\n`)
    await expect(enforceV5OutlineLock({ runDir, action: 'refactor' })).rejects.toThrow(/PLAN_TREE_LOCKED: phase_v5_refactor/)
    expect(existsSync(`${output}.outline-refused`)).toBe(true)
  })

  it('phase 7 refuses to publish a tree that differs from the approved outline', async () => {
    const { runDir } = seedLockedRun('draft')
    const task = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
    await expect(assertOutlineLock({ runDir, task, content: DRAFT, phaseId: 'phase7' })).resolves.toBeUndefined()
    await expect(assertOutlineLock({ runDir, task, content: DRAFT.replace('- X-Func\n', '- X-Func\n    - Extra\n'), phaseId: 'phase7' }))
      .rejects.toThrow(/PLAN_TREE_LOCKED: phase7/)
  })
})
