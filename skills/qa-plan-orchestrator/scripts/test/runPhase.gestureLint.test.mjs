import { describe, expect, it, afterEach } from 'vitest'
import { mkdtemp, mkdir, rm, writeFile, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { emitGestureLintArtifact } from '../lib/spawn/gestureLintArtifact.mjs'

const tempDirs = []
async function makeRunDir() {
  const runDir = await mkdtemp(join(tmpdir(), 'gesture-lint-'))
  tempDirs.push(runDir)
  await mkdir(join(runDir, 'context'), { recursive: true })
  await mkdir(join(runDir, 'drafts'), { recursive: true })
  return runDir
}
afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((d) => rm(d, { recursive: true, force: true })))
})

const figma = `# figma

## Trigger Gestures

| ui_element | actual_gesture | misleading_shorthand |
| --- | --- | --- |
| Copy To menu on dashboard tile | hover tile → click vertical 3-dot menu (kebab) → click "Copy To" | right-click |
`

describe('emitGestureLintArtifact', () => {
  it('writes context/gesture_lint_<id>.md with a "no warnings" body when lint is clean', async () => {
    const runDir = await makeRunDir()
    await writeFile(join(runDir, 'context', 'figma_metadata_BCED-4819.md'), figma, 'utf8')
    await writeFile(join(runDir, 'drafts', 'qa_plan_phase4b_r1.md'),
      '- EndToEnd\n    * <P1> Copy a selector\n        - hover tile → click vertical 3-dot menu (kebab) → click "Copy To"\n', 'utf8')

    await emitGestureLintArtifact('BCED-4819', runDir, join(runDir, 'drafts', 'qa_plan_phase4b_r1.md'))

    const body = await readFile(join(runDir, 'context', 'gesture_lint_BCED-4819.md'), 'utf8')
    expect(body).toContain('# Gesture Shorthand Lint')
    expect(body).toMatch(/no warnings|0 warnings/i)
  })

  it('writes a row per warning when the draft leaks a misleading shorthand', async () => {
    const runDir = await makeRunDir()
    await writeFile(join(runDir, 'context', 'figma_metadata_BCED-4819.md'), figma, 'utf8')
    await writeFile(join(runDir, 'drafts', 'qa_plan_phase4b_r1.md'),
      '- EndToEnd\n    * <P1> Copy a selector\n        - Right-click the Copy To menu on dashboard tile\n', 'utf8')

    await emitGestureLintArtifact('BCED-4819', runDir, join(runDir, 'drafts', 'qa_plan_phase4b_r1.md'))

    const body = await readFile(join(runDir, 'context', 'gesture_lint_BCED-4819.md'), 'utf8')
    expect(body).toMatch(/Copy To menu on dashboard tile/)
    expect(body).toMatch(/right-click/)
    expect(body).toMatch(/line 3/i)
  })

  it('writes the artifact even when figma_metadata is absent', async () => {
    const runDir = await makeRunDir()
    await writeFile(join(runDir, 'drafts', 'qa_plan_phase4b_r1.md'),
      '- EndToEnd\n    * <P1> X\n        - Right-click anything\n', 'utf8')

    await emitGestureLintArtifact('BCED-4819', runDir, join(runDir, 'drafts', 'qa_plan_phase4b_r1.md'))

    const body = await readFile(join(runDir, 'context', 'gesture_lint_BCED-4819.md'), 'utf8')
    expect(body).toContain('# Gesture Shorthand Lint')
    expect(body).toMatch(/no figma_metadata|figma evidence absent/i)
  })

  it('writes an explicit "draft unavailable" marker when the draft path is missing, not "0 warnings"', async () => {
    const runDir = await makeRunDir()
    await writeFile(join(runDir, 'context', 'figma_metadata_BCED-4819.md'), figma, 'utf8')

    const missingDraft = join(runDir, 'drafts', 'does_not_exist.md')
    await emitGestureLintArtifact('BCED-4819', runDir, missingDraft)

    const body = await readFile(join(runDir, 'context', 'gesture_lint_BCED-4819.md'), 'utf8')
    expect(body).toContain('# Gesture Shorthand Lint')
    expect(body).toMatch(/draft unavailable|draft missing/i)
    expect(body).not.toMatch(/0 warnings|no warnings/i)
  })
})
