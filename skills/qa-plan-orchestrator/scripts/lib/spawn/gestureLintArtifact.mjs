// Gesture-shorthand lint artifact writer — moved out of runPhase.mjs
// (batch-8, spawn/CLI domain seam). Sole caller is runSpawnPhase's phase5a
// dispatch (a non-fatal, best-effort lint against the phase5a input draft
// before the review agent runs). Was part of this module's public export
// surface — re-exported from runPhase.mjs (facade).
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { lintGestureShorthand } from '../reviewContracts/gestureShorthandLint.mjs'

export async function emitGestureLintArtifact(featureId, runDir, draftPath) {
  const figmaPath = join(runDir, 'context', `figma_metadata_${featureId}.md`)
  const outPath = join(runDir, 'context', `gesture_lint_${featureId}.md`)

  let figmaBody = ''
  try { figmaBody = await readFile(figmaPath, 'utf8') } catch { figmaBody = '' }

  let draftBody = ''
  let draftReadError = null
  try { draftBody = await readFile(draftPath, 'utf8') } catch (err) { draftReadError = err }

  if (!figmaBody) {
    await writeFile(outPath, '# Gesture Shorthand Lint\n\n_no figma_metadata available — gesture lint skipped._\n', 'utf8')
    return
  }

  if (draftReadError) {
    const reason = draftReadError.code === 'ENOENT' ? 'draft missing' : `draft unavailable (${draftReadError.code || draftReadError.message})`
    await writeFile(
      outPath,
      `# Gesture Shorthand Lint\n\n_${reason} at ${draftPath} — gesture lint skipped._\n`,
      'utf8',
    )
    return
  }

  const { warnings } = lintGestureShorthand(draftBody, figmaBody)
  if (warnings.length === 0) {
    await writeFile(outPath, '# Gesture Shorthand Lint\n\n0 warnings (no warnings).\n', 'utf8')
    return
  }

  const rows = warnings.map((w) =>
    `| line ${w.line_number} | ${w.ui_element} | ${w.leaked_token} | ${w.leaf_text.replace(/\|/g, '\\|')} |`
  )
  const body = [
    '# Gesture Shorthand Lint',
    '',
    `${warnings.length} warning(s):`,
    '',
    '| location | ui_element | leaked_token | leaf_text |',
    '| --- | --- | --- | --- |',
    ...rows,
    '',
  ].join('\n')
  await writeFile(outPath, body, 'utf8')
}
