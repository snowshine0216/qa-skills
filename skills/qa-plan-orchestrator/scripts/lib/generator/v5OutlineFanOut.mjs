// I/O: v5-draft fan-out for large layers (ADR 0037, issue #965).
//   ensureOutlineParts   — one spawn manifest with a qa-outline-section-drafter
//                          request per MISSING part (resume redispatches only
//                          missing/failed parts); a failed part is set aside and
//                          retried once alone, then the stall rule halts.
//   appendFanOutContract — tells the orchestrator draft to write only
//                          cross-subcategory content for split layers, and
//                          lists the duplicate titles code flagged.
//   stitchV5Draft        — stitches the parts into the orchestrator output.
import { appendFile, mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { readJson } from '../../../../../lib/json-io.mjs'
import { runSourceFamilyAgents } from '../spawnAgents.mjs'
import { readLockedOutline } from '../outline/outlineLock.mjs'
import { SECTION_DRAFTER, duplicateTitles, partProblems, planOutlineFanOut, splitLayersOf, stitchOutlineParts } from '../outline/outlineFanOut.mjs'
import { clearStall, recordFailedAttempt } from '../stall/stallRule.mjs'

const FANOUT_MARK = 'Section-drafter fan-out (ADR 0037):'
export const partsDir = (runDir) => join(runDir, 'drafts', 'outline_parts')
export const partPath = (runDir, part) => join(partsDir(runDir), `${part.partId}.md`)
const partStallPhase = (part) => `phase_v5_draft_part:${part.partId}`

async function readIfPresent(path) {
  try { return await readFile(path, 'utf8') } catch (error) { if (error?.code === 'ENOENT') return null; throw error }
}

function sharedSetups(outline) {
  const match = /^## Shared setups\s*\n([\s\S]*?)(?=^## |$(?![\s\S]))/m.exec(outline)
  return match ? match[1].trim() : '- none'
}

function partPrompt({ featureId, part, outline, outputFile }) {
  return [
    `Draft the scenarios of ONE subcategory of the locked plan outline for ${featureId}.`,
    `Layer: ${part.layer}`, `Subcategory: ${part.title}`, `Intent: ${part.intent ?? ''}`,
    `Assigned evidence: ${part.evidence.join(', ') || 'none'}`,
    'Shared setups:', sharedSetups(outline),
    'Write ONLY this subcategory\'s scenarios (8-space `* <P#> title` bullets with steps and expected results). No layer or subcategory line.',
    `Output file: ${outputFile}`,
  ].join('\n')
}

async function plannedParts(runDir) {
  const task = await readJson(join(runDir, 'task.json'), {})
  const outline = await readLockedOutline(runDir, task)
  return outline === null ? { task, outline, parts: [] } : { task, outline, parts: planOutlineFanOut(outline) }
}

async function screenExistingPart({ runDir, part }) {
  const path = partPath(runDir, part)
  const content = await readIfPresent(path)
  if (content === null) return
  const problems = partProblems(content)
  if (problems.length === 0) return clearStall({ runDir, phaseId: partStallPhase(part) })
  const stall = await recordFailedAttempt({
    runDir, phaseId: partStallPhase(part), reasonCode: 'OUTLINE_PART_INVALID', ids: problems,
    question: `The section drafter for "${part.layer} > ${part.title}" failed the same way twice (${problems.join(', ')}). Should this subcategory be drafted by the single drafter, or how should the outline change?`,
  })
  if (stall) throw stall
  await rename(path, `${path}.failed-${Date.now()}`)
}

/** Ensure every part exists and is valid; throws SPAWN_MANIFEST for missing ones. */
export async function ensureOutlineParts({ runDir }) {
  const { task, outline, parts } = await plannedParts(runDir)
  if (parts.length === 0) return []
  for (const part of parts) await screenExistingPart({ runDir, part })
  for (const dir of new Set(parts.map((part) => join(partsDir(runDir), part.partId.split('/')[0])))) await mkdir(dir, { recursive: true })
  const agents = parts.map((part) => {
    const outputFile = partPath(runDir, part)
    return { agentId: `outline-part-${part.partId.replace('/', '-')}`, agentName: SECTION_DRAFTER, outputFile, prompt: partPrompt({ featureId: task.feature_id, part, outline, outputFile }) }
  })
  await runSourceFamilyAgents(agents, { phaseId: 'phase_v5_draft', runDir, manifestPath: join(partsDir(runDir), '.orch-phase_v5_draft-parts-manifest.json') })
  return Promise.all(parts.map(async (part) => ({ ...part, content: await readFile(partPath(runDir, part), 'utf8') })))
}

export async function appendFanOutContract(runDir, pending, partsWithContent) {
  if (pending?.action !== 'draft' || !pending?.prompt_path || partsWithContent.length === 0) return
  const current = await readFile(pending.prompt_path, 'utf8')
  if (current.includes(FANOUT_MARK)) return
  const layers = splitLayersOf(partsWithContent)
  const dups = duplicateTitles(partsWithContent)
  await appendFile(pending.prompt_path, [
    '', '', FANOUT_MARK,
    `The subcategories of ${layers.join(' and ')} are drafted by section drafters and stitched in by code.`,
    'For those layers write ONLY the layer line and its subcategory lines, with NO scenarios under them.',
    'Write the cross-subcategory content yourself: the EndToEnd journeys and the Journey Synthesis table.',
    ...(dups.length ? [
      'Code flagged these duplicate scenario titles across parts. Fix them in a final section:',
      '## Duplicate title fixes', '- <subcategory> | <old title> => <new title>',
      ...dups.map((d) => `  flagged: "${d.title}" in ${d.parts.join(', ')}`),
    ] : []),
    '',
  ].join('\n'), 'utf8')
}

/** Stitch the parts into the completed orchestrator draft (in place). */
export async function stitchV5Draft({ runDir, action }) {
  if (action !== 'draft') return
  const { task, parts } = await plannedParts(runDir)
  const output = task.pending_action?.output_path
  if (parts.length === 0 || !output) return
  const partsWithContent = await Promise.all(parts.map(async (part) => ({ ...part, content: await readFile(partPath(runDir, part), 'utf8') })))
  await writeFile(output, stitchOutlineParts(await readFile(output, 'utf8'), partsWithContent), 'utf8')
}
