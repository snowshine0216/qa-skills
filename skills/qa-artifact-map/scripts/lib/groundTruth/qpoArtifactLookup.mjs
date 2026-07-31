// skills/qa-artifact-map/scripts/lib/groundTruth/qpoArtifactLookup.mjs
//
// Reads a qa-plan-orchestrator run's context/artifact_lookup_<KEY>.md — the
// harness's own self-reported artifact index (see
// skills/qa-plan-orchestrator/scripts/lib/artifact/artifactLookup.mjs) — into
// a Map<relPath, {stageId, note}> ground-truth of what the RUN ITSELF claims
// each context/ file's producing phase is.
//
// Read-only: this module never writes artifact_lookup_<KEY>.md. It reuses the
// row-parsing idiom from that file's own `readExistingLookup` (filter lines
// shaped `| <n> | ... |`, split on '|', trim each cell) rather than a
// markdown-table parser, since that idiom is already proven against the real
// table shape.
//
// Deliberately NOT wired into classifyAll's groundTruthMap by default: the
// self-report is sometimes wrong (see the MISMATCH-CORRECTED notes in
// targets/qa-plan-orchestrator.mjs, where three context/ files are already
// hard-corrected in the rule table itself). This reader exists so a caller can
// compare the rules-based classification against the run's own claim and
// surface any drift — it is independent evidence, not an override authority.

import { readFile } from 'node:fs/promises'
import { fileExists } from '../../../../../lib/json-io.mjs'

const ROW_RE = /^\|\s*\d+\s*\|/

function stripCode(value) {
  return String(value || '').replace(/^`|`$/g, '').trim()
}

// "Phase 5b" -> "phase5b", "Phase 0.5" -> "phase0_5", "Phase 4.5" -> "phase4_5"
function toStageId(sourcePhaseText) {
  const text = String(sourcePhaseText || '').trim()
  const match = text.match(/^Phase\s+(\S+)$/i)
  if (!match) return null
  return `phase${match[1].replace(/\./g, '_')}`
}

// Pure: parse an already-read artifact_lookup_<KEY>.md's content.
export function parseQpoArtifactLookup(content) {
  const map = new Map()
  const lines = String(content || '').split('\n').filter((line) => ROW_RE.test(line))
  for (const line of lines) {
    const cells = line.split('|').slice(1, -1).map((cell) => cell.trim())
    if (cells.length < 7) continue
    const relPath = stripCode(cells[2])
    const sourcePhaseText = cells[6]
    const stageId = toStageId(sourcePhaseText)
    if (!relPath || !stageId) continue
    map.set(relPath, {
      stageId,
      note: `artifact_lookup self-report: "${sourcePhaseText.trim()}"`,
    })
  }
  return map
}

// I/O at edge: read + parse a real run's lookup file. Returns an empty Map
// when the file does not exist (a run that has not reached Phase 2 yet, or a
// target other than qa-plan-orchestrator).
export async function readQpoArtifactLookup(lookupPathAbsPath) {
  if (!(await fileExists(lookupPathAbsPath))) return new Map()
  const content = await readFile(lookupPathAbsPath, 'utf8')
  return parseQpoArtifactLookup(content)
}
