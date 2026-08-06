// I/O: gather normalized Phase 5a seed inputs from a run directory AFTER
// artifact-producing prepasses have finished (collapse + duplicate overflow).
import { createHash } from 'node:crypto'
import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { extractRowsForSection } from '../qaPlanGrammar/qaPlanTableGrammar.mjs'
import { parseRiskLedgerJson } from '../risk/riskVectorContract.mjs'
import {
  buildPhase5aSeedManifest,
  buildPhase5aSeedModel,
} from './phase5aReviewSeed.mjs'

export const PHASE5A_SEED_GENERATOR_ID = 'phase5a-review-seed-generator'

const sha256Text = (value) => createHash('sha256').update(String(value), 'utf8').digest('hex')

export const PHASE5A_SEED_GENERATOR_DIGEST = sha256Text(PHASE5A_SEED_GENERATOR_ID)

// Same exclusions as postValidatePhase5a context audit — seeds stay outside context/.
const SEED_CONTEXT_EXCLUDED_PREFIXES = [
  'runtime_setup_',
  'review_notes_',
  'review_delta_',
  'checkpoint_audit_',
  'checkpoint_delta_',
  'quality_delta_',
  'finalization_record_',
]

async function readContextArtifacts(runDir) {
  const contextDir = join(runDir, 'context')
  const names = (await readdir(contextDir).catch(() => []))
    .filter((name) => name.endsWith('.md'))
    .filter((name) => !SEED_CONTEXT_EXCLUDED_PREFIXES.some((p) => name.startsWith(p)))
    .sort()
  const artifacts = []
  for (const name of names) {
    const content = await readFile(join(contextDir, name), 'utf8').catch(() => '')
    artifacts.push({ relPath: `context/${name}`, content })
  }
  return artifacts
}

function parseAcceptanceCriteria(ledgerMarkdown) {
  const rows = extractRowsForSection(ledgerMarkdown, '## Acceptance Criteria Traceability', 2)
  return rows
    .map((cells) => ({
      acId: String(cells[0] || '').trim(),
      acText: String(cells[1] || '').trim(),
    }))
    .filter((row) => /^AC\d+$/.test(row.acId))
}

function parseRiskVectors(ledgerJson) {
  const { riskVectors } = parseRiskLedgerJson(ledgerJson || {})
  if (!Array.isArray(riskVectors)) return []
  return riskVectors.map((row) => ({
    riskId: String(row.display_id || row.id || '').trim(),
    priority: String(row.priority || '').trim(),
  })).filter((row) => row.riskId)
}

/**
 * @returns {Promise<{
 *   model: ReturnType<typeof buildPhase5aSeedModel>,
 *   manifest: ReturnType<typeof buildPhase5aSeedManifest>,
 *   inputHashes: Record<string, string>,
 * }>}
 */
export async function gatherPhase5aSeedBundle({ featureId, runDir, priorDraftPath }) {
  const priorDraftMarkdown = await readFile(priorDraftPath, 'utf8')
  const contextArtifacts = await readContextArtifacts(runDir)
  const ledgerMdPath = join(runDir, 'context', `coverage_ledger_${featureId}.md`)
  const ledgerJsonPath = join(runDir, 'context', `coverage_ledger_${featureId}.json`)
  const ledgerMarkdown = await readFile(ledgerMdPath, 'utf8').catch(() => '')
  const ledgerJson = await readFile(ledgerJsonPath, 'utf8')
    .then((text) => JSON.parse(text))
    .catch(() => ({}))
  const acceptanceCriteria = parseAcceptanceCriteria(ledgerMarkdown)
  const riskVectors = parseRiskVectors(ledgerJson)
  const inputs = { contextArtifacts, priorDraftMarkdown, acceptanceCriteria, riskVectors }
  const inputHashes = {
    prior_draft: sha256Text(priorDraftMarkdown),
    context_artifacts: sha256Text(JSON.stringify(contextArtifacts)),
    acceptance_criteria: sha256Text(JSON.stringify(acceptanceCriteria)),
    risk_vectors: sha256Text(JSON.stringify(riskVectors)),
  }
  const model = buildPhase5aSeedModel(inputs)
  const manifest = buildPhase5aSeedManifest({
    model,
    inputHashes,
    generatorDigest: PHASE5A_SEED_GENERATOR_DIGEST,
  })
  return { model, manifest, inputHashes }
}
