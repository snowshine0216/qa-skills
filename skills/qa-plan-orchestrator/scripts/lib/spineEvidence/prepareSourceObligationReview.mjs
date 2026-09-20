import { readFile, rename } from 'node:fs/promises'
import { join } from 'node:path'
import { fileExists, readJson, writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { runSingleAgent, runSourceFamilyAgents } from '../spawnAgents.mjs'
import { ensureSourceObligationReview } from './sourceReviewIo.mjs'
import { canonicalJsonBytes, sha256 } from './spineCoverageReceipt.mjs'
import { buildSourceObligationPacket } from './sourcePacket.mjs'
import { allowedPhase1SourcePath, confinedSourcePath } from './sourcePathPolicy.mjs'

const candidatePath = (runDir, family) => join(runDir, 'context', `spine_source_candidates_${family}.json`)

async function sourcePaths(runDir, manifest) {
  return Object.fromEntries((manifest.sources ?? []).map((source) => {
    const resolved = confinedSourcePath(runDir, source.path)
    return [source.source_id, resolved.absolutePath]
  }))
}

async function normalizeCandidateSources({ featureId, runDir, candidates }) {
  return Promise.all(candidates.map(async (candidate) => ({
    ...candidate,
    sources: await Promise.all((candidate.sources ?? []).map(async (source) => {
      const allowed = await allowedPhase1SourcePath({
        runDir, featureId, family: candidate.source_family, sourcePath: source.path,
      })
      if (!allowed) throw new Error(`SPINE_SOURCE_PATH_NOT_SELECTED: ${source.path}`)
      return { ...source, path: confinedSourcePath(runDir, source.path).relativePath }
    })),
  })))
}

function reviewPrompt({ featureId, manifestPath, ledgerPath, reviewPath }) {
  return [
    `Independently review the complete source-obligation packet for ${featureId}.`,
    `Read ${manifestPath} and ${ledgerPath}; follow every declared source path and inspect raw evidence, not only summaries.`,
    'Check every evidenced fixture/input family, operation, validation boundary, outcome, interaction, failed capture, and materially linked implementation-design page.',
    `Set feature_id to ${featureId}.`,
    'Use status needs_clarification only for an evidence-bound typed unresolved applicability obligation (`required_client_journey.status=unresolved`); otherwise status must be accepted or changes_required.',
    'Write exact manifest/obligation hashes, one source disposition per captured source, missing_families, and concrete findings with source spans.',
    `Write only the review JSON to ${reviewPath}. Do not edit candidates or source evidence.`,
  ].join('\n')
}

function repairPrompt({ featureId, family, reviewPath, outputPath }) {
  return [
    `Repair the ${family} source-obligation candidate ledger for ${featureId}.`,
    `Read the rejected independent review at ${reviewPath} and the existing captured ${family} evidence under this run's context directory.`,
    'Address every applicable finding by recapturing evidence when needed and correcting source spans, variants, operations, outcomes, interactions, or dispositions.',
    `Write only the corrected candidate JSON with sources and obligations arrays to ${outputPath}.`,
  ].join('\n')
}

async function redispatchRejectedCandidates({ featureId, runDir, families, reviewPath, reviewBytes }) {
  const archivedReview = `${reviewPath}.changes-required-${sha256(reviewBytes).slice(0, 12)}.json`
  await rename(reviewPath, archivedReview)
  const agents = []
  for (const family of families) {
    const outputFile = candidatePath(runDir, family)
    const bytes = await readFile(outputFile, 'utf8')
    await rename(outputFile, `${outputFile}.changes-required-${sha256(bytes).slice(0, 12)}.json`)
    agents.push({
      agentId: `spine-source-repair-${family}-${featureId}`, agentName: `qa-evidence-${family}`, outputFile,
      prompt: repairPrompt({ featureId, family, reviewPath: archivedReview, outputPath: outputFile }),
    })
  }
  return runSourceFamilyAgents(agents, { phaseId: 'phase2_5', runDir })
}

function affectedFamilies(review, manifest, requestedFamilies) {
  const bySource = new Map((manifest.sources ?? []).map((source) => [source.source_id, source.source_family]))
  const named = new Set(review.missing_families ?? [])
  for (const finding of review.findings ?? []) {
    if (finding.source_family) named.add(finding.source_family)
    if (finding.source_id && bySource.has(finding.source_id)) named.add(bySource.get(finding.source_id))
  }
  const affected = requestedFamilies.filter((family) => named.has(family))
  return affected.length ? affected : requestedFamilies
}

export async function prepareSourceObligationReview({ featureId, runDir, requestedFamilies = [] }) {
  const paths = requestedFamilies.map((family) => candidatePath(runDir, family))
  const present = await Promise.all(paths.map(fileExists))
  if (requestedFamilies.length === 0) return { strict: false }
  const missing = requestedFamilies.filter((_, index) => !present[index])
  if (missing.length) throw new Error(`SPINE_SOURCE_CANDIDATES_MISSING: ${missing.join(', ')}`)
  const loaded = await Promise.all(paths.map(async (path, index) => ({
    ...(await readJson(path)), source_family: requestedFamilies[index],
  })))
  const candidates = await normalizeCandidateSources({ featureId, runDir, candidates: loaded })
  const { manifest, ledger } = buildSourceObligationPacket(featureId, candidates)
  const context = join(runDir, 'context')
  const manifestPath = join(context, 'spine_source_manifest.json')
  const ledgerPath = join(context, 'spine_source_obligations.json')
  const reviewPath = join(context, 'spine_source_review.json')
  await writeJsonAtomic(manifestPath, manifest)
  await writeJsonAtomic(ledgerPath, ledger)
  if (await fileExists(reviewPath)) {
    const reviewBytes = await readFile(reviewPath, 'utf8')
    const review = JSON.parse(reviewBytes)
    const ledgerBytes = canonicalJsonBytes(ledger)
    const current = review.source_manifest_sha256 === ledger.source_manifest_sha256
      && review.obligations_sha256 === sha256(ledgerBytes)
    if (current && review.status === 'changes_required') {
      const families = affectedFamilies(review, manifest, requestedFamilies)
      await redispatchRejectedCandidates({ featureId, runDir, families, reviewPath, reviewBytes })
    }
    if (!current) await rename(reviewPath, `${reviewPath}.stale-${sha256(reviewBytes).slice(0, 12)}.json`)
  }
  if (!(await fileExists(reviewPath))) {
    await runSingleAgent(`spine-source-review-${featureId}`, reviewPrompt({ featureId, manifestPath, ledgerPath, reviewPath }), reviewPath, {
      phaseId: 'phase2_5', runDir, agentName: 'qa-reviewer',
    })
  }
  await ensureSourceObligationReview({ manifestPath, ledgerPath, reviewPath, sourcePathsById: await sourcePaths(runDir, manifest) })
  return { strict: true, manifest, ledger, reviewPath }
}
