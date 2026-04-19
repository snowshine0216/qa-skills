/**
 * feedbackFile.mjs — round-to-round feedback artifact writer/reader.
 *
 * Writes <runDir>/context/<phaseId>_round_feedback.md listing the validators
 * that failed the previous round. promptBuilders.loadRoundFeedback reads it
 * when the next round starts and prepends a "FIX THESE FIRST" block to the
 * phase task description.
 *
 * Lifecycle: overwritten each failed round; deleted on success so stale
 * feedback never leaks into a later retry.
 */
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { getHint } from './enhancementHints.mjs'

export const FEEDBACK_LINE_LIMIT = 120
const EXCERPT_MAX_CHARS = 80

function feedbackPath(runDir, phaseId) {
  return join(runDir, 'context', `${phaseId}_round_feedback.md`)
}

function extractExcerpt(failures) {
  const first = Array.isArray(failures) && failures.length > 0 ? String(failures[0]) : ''
  const match = first.match(/excerpt:\s*["']?([^"']+)["']?/i)
  const raw = match ? match[1] : first
  return raw.length > EXCERPT_MAX_CHARS ? raw.slice(0, EXCERPT_MAX_CHARS) + '…' : raw
}

function renderValidatorBlock(v) {
  const hint = getHint(v.name)
  const excerpt = extractExcerpt(v.failures)
  const excerptLine = excerpt ? `Offending excerpt: \`${excerpt.replace(/`/g, "'")}\`` : ''
  return [
    `## ${v.name}`,
    (v.failures || [])[0] || hint.why_summary,
    excerptLine,
    `Enhancement hint: ${hint.enhancement_suggestion}`,
  ].filter((line) => line.length > 0).join('\n')
}

function truncateLines(text, limit) {
  const lines = text.split('\n')
  if (lines.length <= limit) return text
  return lines.slice(0, limit).join('\n') + '\n\n# truncated'
}

export async function writeFeedbackFile({ runDir, phaseId, round, validators }) {
  const failed = (validators || []).filter((v) => !v.ok)
  const frontmatter = [
    '---',
    `phase: ${phaseId}`,
    `round_failed: ${round}`,
    `next_round: ${round + 1}`,
    'validators_failed:',
    ...failed.map((v) => `  - ${v.name}`),
    `generated_at: ${new Date().toISOString()}`,
    '---',
    '',
  ].join('\n')
  const header = `# ${phaseId} — Round ${round} feedback\n\nThe previous round failed these checks. Fix them in the next round:\n`
  const body = failed.map(renderValidatorBlock).join('\n\n')
  const full = `${frontmatter}\n${header}\n${body}\n`
  const bounded = truncateLines(full, FEEDBACK_LINE_LIMIT)
  await mkdir(join(runDir, 'context'), { recursive: true })
  await writeFile(feedbackPath(runDir, phaseId), bounded, 'utf8')
}

export async function readFeedbackFile({ runDir, phaseId }) {
  try {
    return await readFile(feedbackPath(runDir, phaseId), 'utf8')
  } catch (err) {
    if (err.code === 'ENOENT') return null
    throw err
  }
}

export async function deleteFeedbackFile({ runDir, phaseId }) {
  await rm(feedbackPath(runDir, phaseId), { force: true })
}
