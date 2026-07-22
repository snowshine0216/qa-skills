// Mirrored leaf test for scripts/lib/spawn/gestureLintArtifact.mjs — the
// non-fatal, best-effort gesture-shorthand lint runSpawnPhase's phase5a
// dispatch runs against the input draft before the review agent runs.
import { describe, it, expect, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { emitGestureLintArtifact } from '../../lib/spawn/gestureLintArtifact.mjs'

async function buildFixture() {
  const runDir = mkdtempSync(join(tmpdir(), 'gesture-lint-'))
  mkdirSync(join(runDir, 'context'), { recursive: true })
  mkdirSync(join(runDir, 'drafts'), { recursive: true })
  return runDir
}

describe('emitGestureLintArtifact', () => {
  let runDir
  afterEach(() => {
    if (runDir) { rmSync(runDir, { recursive: true, force: true }); runDir = undefined }
  })

  it('writes a "skipped" artifact when no figma_metadata artifact is present', async () => {
    runDir = await buildFixture()
    const draftPath = join(runDir, 'drafts', 'qa_plan_phase5a_r1.md')
    writeFileSync(draftPath, '- EndToEnd\n    * <P1> scenario\n')

    await emitGestureLintArtifact('FEAT-1', runDir, draftPath)

    const outPath = join(runDir, 'context', 'gesture_lint_FEAT-1.md')
    expect(readFileSync(outPath, 'utf8')).toContain('no figma_metadata available — gesture lint skipped')
  })

  it('writes a "draft missing" artifact when figma metadata exists but the draft path does not', async () => {
    runDir = await buildFixture()
    writeFileSync(join(runDir, 'context', 'figma_metadata_FEAT-1.md'), '# Figma metadata\n\nswipe left to delete\n')
    const missingDraftPath = join(runDir, 'drafts', 'qa_plan_phase5a_r1.md')

    await emitGestureLintArtifact('FEAT-1', runDir, missingDraftPath)

    const outPath = join(runDir, 'context', 'gesture_lint_FEAT-1.md')
    expect(readFileSync(outPath, 'utf8')).toContain('draft missing')
  })

  it('reports 0 warnings when the draft contains no leaked gesture-shorthand tokens', async () => {
    runDir = await buildFixture()
    writeFileSync(join(runDir, 'context', 'figma_metadata_FEAT-1.md'), '# Figma metadata\n\nswipe left to delete\n')
    const draftPath = join(runDir, 'drafts', 'qa_plan_phase5a_r1.md')
    writeFileSync(draftPath, '- EndToEnd\n    * <P1> scenario\n        - Tap the delete icon\n')

    await emitGestureLintArtifact('FEAT-1', runDir, draftPath)

    const outPath = join(runDir, 'context', 'gesture_lint_FEAT-1.md')
    expect(readFileSync(outPath, 'utf8')).toContain('0 warnings (no warnings)')
  })

  it('renders a warnings table row when the draft uses shorthand for a documented ui_element', async () => {
    runDir = await buildFixture()
    writeFileSync(
      join(runDir, 'context', 'figma_metadata_FEAT-1.md'),
      '## Trigger Gestures\n| Save button | long-press and hold | tap |\n',
    )
    const draftPath = join(runDir, 'drafts', 'qa_plan_phase5a_r1.md')
    writeFileSync(draftPath, '- tap the Save button to save\n')

    await emitGestureLintArtifact('FEAT-1', runDir, draftPath)

    const body = readFileSync(join(runDir, 'context', 'gesture_lint_FEAT-1.md'), 'utf8')
    expect(body).toContain('1 warning(s)')
    expect(body).toContain('| line 1 | Save button | tap |')
  })
})
