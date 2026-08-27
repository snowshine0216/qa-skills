import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { latestQaPlanHint } from '../../lib/inputs/latestQaPlanHint.mjs'

const writePlan = (root, feature, runId) => {
  const runDir = join(root, 'output', 'qa-plan-orchestrator', feature, 'runs', runId)
  mkdirSync(runDir, { recursive: true })
  const path = join(runDir, 'qa_plan_final.md')
  writeFileSync(path, `# ${runId}\n`)
  return path
}

describe('latestQaPlanHint', () => {
  let mainRoot

  beforeEach(() => {
    mainRoot = mkdtempSync(join(tmpdir(), 'qa-wdio-qpo-hint-'))
  })

  afterEach(() => {
    rmSync(mainRoot, { recursive: true, force: true })
  })

  it('returns empty when the QPO tree is missing', async () => {
    expect(await latestQaPlanHint({ mainRoot, feature: 'BCED-5250' })).toBe('')
  })

  it('returns empty when feature or mainRoot is blank', async () => {
    expect(await latestQaPlanHint({ mainRoot: '', feature: 'BCED-5250' })).toBe('')
    expect(await latestQaPlanHint({ mainRoot, feature: '' })).toBe('')
  })

  it('returns the lexicographically latest run that has qa_plan_final.md', async () => {
    writePlan(mainRoot, 'BCED-5250', '20260818T092607Z-aaaaaaa1')
    const latest = writePlan(mainRoot, 'BCED-5250', '20260818T092607Z-zzzzzzz9')
    expect(await latestQaPlanHint({ mainRoot, feature: 'BCED-5250' })).toBe(latest)
  })

  it('skips a newer run dir that does not contain the plan file', async () => {
    const older = writePlan(mainRoot, 'BCED-5250', '20260818T092607Z-aaaaaaa1')
    mkdirSync(
      join(mainRoot, 'output', 'qa-plan-orchestrator', 'BCED-5250', 'runs', '20260818T092607Z-zzzzzzz9'),
      { recursive: true },
    )
    expect(await latestQaPlanHint({ mainRoot, feature: 'BCED-5250' })).toBe(older)
  })
})
