import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'

const EXCLUDED_CONTEXT_PREFIXES = [
  'runtime_setup_', 'review_notes_', 'review_delta_', 'checkpoint_audit_',
  'checkpoint_delta_', 'phase5a_refactor_repair_feedback_',
  'phase5b_refactor_repair_feedback_', 'research_phase5b_', 'quality_delta_',
  'finalization_record_', 'foundational_readiness_', 'validator_feedback_',
  'phase5a_round_feedback', 'phase5b_round_feedback',
]

async function contextRows(runDir, { evidenceOnly = false } = {}) {
  const contextDir = join(runDir, 'context')
  const names = (await readdir(contextDir))
    .filter((name) => name.endsWith('.md'))
    .filter((name) => !EXCLUDED_CONTEXT_PREFIXES.some((prefix) => name.startsWith(prefix)))
    .filter((name) => !evidenceOnly || !name.startsWith('artifact_lookup_'))
    .sort()
  return Promise.all(names.map(async (name) => ({
    path: `context/${name}`,
    absolutePath: join(contextDir, name),
    content: await readFile(join(contextDir, name), 'utf8'),
  })))
}

export async function listContextAuditRequirements(runDir) {
  const rows = await contextRows(runDir)
  return rows.flatMap(({ path, content }) => {
    const sections = content.match(/^##\s+.+$/gm) || []
    return sections.length === 0
      ? [`${path}::(document)`]
      : sections.map((heading) => `${path}::${heading.trim()}`)
  })
}

async function fileInput(role, path, { optional = false } = {}) {
  try {
    return { role, kind: optional ? 'optional_file' : 'file', path, content: await readFile(path, 'utf8'), ...(optional ? { absent: false } : {}) }
  } catch (error) {
    if (!optional || error?.code !== 'ENOENT') throw error
    return { role, kind: 'optional_file', path, content: '', absent: true }
  }
}

async function refreshFileInput(input) {
  try {
    return { content: await readFile(input.path, 'utf8'), ...(input.kind === 'optional_file' ? { absent: false } : {}) }
  } catch (error) {
    if (input.kind === 'optional_file' && input.absent === true && error?.code === 'ENOENT') {
      return { content: '', absent: true }
    }
    throw new Error(`${input.role} (${input.path}): ${error.message}`)
  }
}

export async function buildFoundationalEvidenceInputs({ runDir, featureId, round, beforePath, reviewNotesPath }) {
  const context = await contextRows(runDir, { evidenceOnly: true })
  return [
    {
      role: 'context_inventory', kind: 'context_inventory', path: 'context/*.md',
      content: JSON.stringify(context.map((row) => row.path)),
    },
    ...context.map((row) => ({
      role: `context_source:${row.path}`, kind: 'file', path: row.absolutePath, content: row.content,
    })),
    await fileInput('review_notes', reviewNotesPath),
    await fileInput('prior_draft', beforePath),
    await fileInput('preservation_audit', join(runDir, `coverage_preservation_audit_phase5a_r${round}.json`), { optional: true }),
    await fileInput('risk_traceability', join(runDir, 'context', `risk_traceability_${featureId}.json`), { optional: true }),
  ]
}

export async function refreshFoundationalEvidenceInputs(runDir, inputs = []) {
  return Promise.all(inputs.map(async (input) => {
    const refreshed = input.kind === 'context_inventory'
      ? { content: JSON.stringify((await contextRows(runDir, { evidenceOnly: true })).map((row) => row.path)) }
      : await refreshFileInput(input)
    return { ...input, ...refreshed }
  }))
}
