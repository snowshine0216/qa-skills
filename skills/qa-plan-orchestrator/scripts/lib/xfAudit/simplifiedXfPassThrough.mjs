// I/O: simplified-path phase 4.5 (ADR 0037, #963). XF selection ran before the
// outline, so this step only carries the v5 draft forward as the phase-4.5
// round (Usage section stripped) — it never creates a section or inserts a
// scenario. xf_audit.json and its summary were written at selection time.
import { mkdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { writeFileAtomic } from '../../../../../lib/json-io.mjs'
import { recordNonLlmUsage } from '../../../../../lib/cost-tracker/recordNonLlmUsage.mjs'
import { resolvePreviousDraftPath } from '../draftPaths/draftPathResolver.mjs'
import { stripTrailingUsageSection } from '../generator/stripTrailingUsageSection.mjs'
import { getNextPhaseRound } from '../workflowState/phaseOrder.mjs'
import { saveState } from '../workflowState/runStateIO.mjs'
import { writeArtifactLookup } from '../artifact/artifactLookup.mjs'

export async function passThroughSimplifiedDraft({ featureId, runDir, state, log = console.log }) {
  const { task } = state
  const sourcePath = await resolvePreviousDraftPath(task, runDir, 'phase4_5')
  const draft = stripTrailingUsageSection(await readFile(sourcePath, 'utf8'))
  const round = getNextPhaseRound(task, 'phase4_5') || 1
  const draftOutPath = join(runDir, 'drafts', `qa_plan_phase4_5_r${round}.md`)
  await mkdir(join(runDir, 'drafts'), { recursive: true })
  await writeFileAtomic(draftOutPath, draft)
  log('[phase4.5] simplified: XF patterns were selected before the outline; the draft passes through unchanged')
  task.current_phase = 'phase_4_5_xf_audit'
  task.latest_draft_path = draftOutPath
  task.latest_draft_phase = 'phase4_5'
  task.phase4_5_round = round
  task.phase4_5_material_outputs_written = true
  await writeArtifactLookup(featureId, runDir)
  await saveState(state)
  await recordNonLlmUsage('phase4_5', 1, runDir)
  log('PHASE_4_5_COMPLETE')
}
