import { cp, mkdir, readFile, readdir, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { loadState } from '../../lib/workflowState/runStateIO.mjs'
import { buildSinglePhaseReviewAgent } from '../../lib/promptDrafting/phaseAgentBuilders.mjs'
import { PHASE5A_UNRESOLVED_SENTINEL } from '../../lib/reviewLoop/phase5aReviewSeedConstants.mjs'
import { emitGestureLintArtifact } from '../../lib/spawn/gestureLintArtifact.mjs'

const fixtureError = (message) => new Error(`FROZEN_FIXTURE_ACCEPTANCE_INVALID: ${message}`)
const readJson = async (path) => JSON.parse(await readFile(path, 'utf8'))

async function replaceFixtureTokens(root, tokens) {
  for (const name of await readdir(root)) {
    const path = join(root, name)
    const info = await stat(path)
    if (info.isDirectory()) await replaceFixtureTokens(path, tokens)
    else {
      const text = await readFile(path, 'utf8')
      const updated = Object.entries(tokens).reduce(
        (value, [token, replacement]) => value.replaceAll(token, replacement),
        text,
      )
      if (updated !== text) await writeFile(path, updated)
    }
  }
}

async function canonicalRiskId(runDir, featureId) {
  const ledger = await readJson(join(runDir, 'context', `coverage_ledger_${featureId}.json`))
  const id = ledger.risk_vectors?.[0]?.id
  if (!/^risk_[0-9a-f]{8}$/.test(String(id || ''))) throw fixtureError('Phase 3 did not canonicalize its risk id')
  return id
}

function fillSeedRow(line, values) {
  return values.reduce(
    (hydrated, value) => hydrated.replace(PHASE5A_UNRESOLVED_SENTINEL, value),
    line,
  )
}

function hydrateSeedMarkdown(seed, digest) {
  const replacements = {
    '## Context Artifact Coverage Audit': ['consumed', 'Core Functional Flows', 'checked', 'frozen fixture evidence'],
    '## Coverage Preservation Audit': ['preserved', 'canonical phase 4b draft', 'pass', 'preserved byte-for-byte'],
    '## Section Review Checklist': ['fixture checkpoint', 'pass', 'canonical phase 4b draft', 'none'],
    '## Coverage Completeness Lens Audit': ['no', 'frozen fixture has no matching structural shape', 'none', 'n/a'],
    '## Risk Traceability Audit': ['folder-switch scenario', 'direct', 'frozen fixture route', 'pass'],
  }
  const hydrated = [`<!-- QPO_PHASE5A_SEED_DIGEST:${digest} -->`]
  let section = ''
  let acceptanceCriteriaRows = 0
  for (const line of seed.split('\n')) {
    if (line.startsWith('## ')) {
      if (section === '## Acceptance Criteria Coverage Audit' && acceptanceCriteriaRows === 0) {
        hydrated.push('', '_no acceptance criteria — gate auto-satisfied_', '')
      }
      section = line
    }
    if (section === '## Acceptance Criteria Coverage Audit' && line.includes(PHASE5A_UNRESOLVED_SENTINEL)) {
      acceptanceCriteriaRows += 1
      hydrated.push(fillSeedRow(line, ['mapped', 'folder-switch scenario']))
    } else {
      hydrated.push(replacements[section] && line.includes(PHASE5A_UNRESOLVED_SENTINEL)
        ? fillSeedRow(line, replacements[section])
        : line)
    }
  }
  return hydrated.join('\n')
}

async function hydratePhase5aReview(runDir, featureId) {
  const seedPath = join(runDir, 'seeds', 'phase5a_review_r1.md')
  const manifest = await readJson(join(runDir, 'seeds', 'phase5a_review_r1.json'))
  const reviewPath = join(runDir, 'context', `review_notes_${featureId}_phase5a_r1.md`)
  await writeFile(reviewPath, hydrateSeedMarkdown(await readFile(seedPath, 'utf8'), manifest.seed_digest))
}

async function preparePhase5aCache(runDir, featureId, previousDraft) {
  const { task } = await loadState(featureId, runDir)
  await emitGestureLintArtifact(featureId, runDir, join(runDir, 'drafts', previousDraft))
  await buildSinglePhaseReviewAgent('phase5a', featureId, runDir, task, {
    round: 1,
    phase5aReviewSeed: true,
  })
  await hydratePhase5aReview(runDir, featureId)
}

export async function stageCachedPhase({ cacheRoot, phaseId, runDir, featureId }) {
  const source = join(cacheRoot, phaseId)
  try { await stat(source) } catch { return }
  await mkdir(runDir, { recursive: true })
  await cp(source, runDir, { recursive: true })
  const previousDrafts = {
    phase5a: 'qa_plan_phase4_5_r1.md', phase5b: 'qa_plan_phase5a_r1.md', phase6: 'qa_plan_phase5b_r1.md',
  }
  const nextDrafts = {
    phase5a: 'qa_plan_phase5a_r1.md', phase5b: 'qa_plan_phase5b_r1.md', phase6: 'qa_plan_phase6_r1.md',
  }
  if (previousDrafts[phaseId]) {
    await cp(join(runDir, 'drafts', previousDrafts[phaseId]), join(runDir, 'drafts', nextDrafts[phaseId]))
  }
  const tokens = { '__FEATURE_ID__': featureId }
  if (['phase4a', 'phase4b', 'phase5a', 'phase5b', 'phase6'].includes(phaseId)) {
    tokens.__RISK_ID__ = await canonicalRiskId(runDir, featureId)
  }
  await replaceFixtureTokens(runDir, tokens)
  if (phaseId === 'phase5a') await preparePhase5aCache(runDir, featureId, previousDrafts.phase5a)
}
