// Discovery -> stage-1 rank -> hydrate shortlist -> stage-2 rerank pipeline
// (spec §3/§5/§6, plan Task 13 split — kept separate so retrieve.mjs stays
// thin orchestration). I/O edge: every remote/worker call goes through the
// injected `deps` (already bound to a resolved Confluence config by the
// caller — spec §13's "config-free fns" contract).
import { readFile } from 'node:fs/promises'
import { relative, sep } from 'node:path'
import { nowIso } from '../../../../../lib/json-io.mjs'
import { buildSiblingQueries, rankSiblingCandidates, rerankHydratedCandidates } from './ranker.mjs'
import { RANKER_CONFIG, rankerConfigHash } from './rankerConfig.mjs'
import { discoverCandidates, catalogStats } from './candidateDiscovery.mjs'
import { hydrateSiblingCandidate } from './hydrate.mjs'
import { buildSiblingManifest } from './manifest.mjs'
import { isUsableMarkdownRow } from './manifestRows.mjs'

export function toRepoRelative(repoRoot, absPath) {
  return relative(repoRoot, absPath).split(sep).join('/')
}

function baseGeneration({ generationId, generationPathRel, indexPageId, profileHash, outcome, degraded = false }) {
  return {
    generation_id: generationId,
    generation_path: generationPathRel,
    created_at: nowIso(),
    index_page_id: indexPageId,
    outcome,
    profile_hash: profileHash,
    ranker_version: RANKER_CONFIG.ranker_version,
    ranker_config_hash: rankerConfigHash(RANKER_CONFIG),
    degraded,
  }
}

// Insufficient-metadata generation: no phrase/distinctive token means the
// profile can never legitimately rank anything, so this NEVER calls
// deps.searchPages/listChildren (spec §4: "must not run a broad generic or
// empty search").
export function buildInsufficientManifest({ generationId, generationPathRel, indexPageId, profileHash, profile }) {
  return buildSiblingManifest({
    generation: baseGeneration({ generationId, generationPathRel, indexPageId, profileHash, outcome: 'empty' }),
    profile,
    ranking: { selected: [], rejected: [] },
    artifacts: [],
    failures: [{ stage: 'profile', code: 'insufficient-metadata', message: 'insufficient retrieval metadata', retryable: false }],
  })
}

// Last-resort manifest for an unexpected exception anywhere in the pipeline
// (retrieve.mjs's outer catch — spec §7/§13 "never throws"). Deliberately
// does not reuse buildInsufficientManifest: that would require constructing
// then mutating an already-built manifest object, which violates this
// repo's immutability rule (CLAUDE.md) — every field is set once, correctly,
// at construction time instead.
export function buildUnreachableManifest({ generationId, generationPathRel, indexPageId, profileHash, message }) {
  return buildSiblingManifest({
    generation: baseGeneration({ generationId, generationPathRel, indexPageId, profileHash, outcome: 'unreachable', degraded: true }),
    profile: {},
    ranking: { selected: [], rejected: [] },
    artifacts: [],
    failures: [{ stage: 'retrieval', code: 'unexpected', message, retryable: false }],
  })
}

function discoveryFailureRows(sources) {
  return (sources || [])
    .filter((s) => !s.ok)
    .map((s) => ({ stage: 'discovery', code: 'source-unreachable', message: `${s.name} unreachable: ${s.error}`, retryable: true }))
}

async function readUsableText(artifacts, kind) {
  const row = artifacts.find((a) => a.kind === kind && a.status === 'usable')
  return row ? readFile(row.path, 'utf8') : ''
}

async function readAllUsableText(artifacts, kind) {
  const rows = artifacts.filter((a) => a.kind === kind && a.status === 'usable')
  return Promise.all(rows.map((r) => readFile(r.path, 'utf8')))
}

// Hydrates every stage-1-eligible candidate (already capped at hydrate_cap by
// rankSiblingCandidates) and attaches the raw page-body/XMind TEXT that
// rerankHydratedCandidates' stage-2 scoring needs. `_artifacts` carries the
// still-ABSOLUTE-path hydration rows through to the caller for repo-relative
// conversion + selected-page filtering after stage-2 decides the final set.
async function hydrateShortlist({ eligible, generationDirAbs, deps }) {
  const hydrated = []
  const failures = []
  let degraded = false
  for (const candidate of eligible) {
    const source = candidate.folder_id !== undefined ? 'folder-catalog' : 'search'
    const result = await hydrateSiblingCandidate({ candidate, source, generationDir: generationDirAbs, limits: undefined, deps })
    failures.push(...result.failures)
    if (result.degraded) degraded = true
    hydrated.push({
      ...candidate,
      page_body: await readUsableText(result.artifacts, 'page-md'),
      xmind_texts: await readAllUsableText(result.artifacts, 'xmind-md'),
      _artifacts: result.artifacts,
    })
  }
  return { hydrated, failures, degraded }
}

// used/empty/unreachable per spec §7 outcome semantics: both discovery
// sources failing, or a non-empty selection that produced zero usable
// artifacts, both mean "we tried and got nothing usable" (unreachable) —
// distinct from a legitimately empty pertinent-result set.
function decideOutcome({ sources, selectedCount, usableArtifactCount }) {
  const bothSourcesFailed = (sources || []).length > 0 && sources.every((s) => !s.ok)
  if (bothSourcesFailed) return 'unreachable'
  if (selectedCount > 0 && usableArtifactCount === 0) return 'unreachable'
  if (selectedCount === 0) return 'empty'
  return 'used'
}

// Full discovery -> hydrate -> rerank -> manifest pipeline for a sufficient
// profile. Never called for an insufficient profile (caller branches first).
export async function buildFullManifest({ profile, profileHash, indexPageId, deps, signal, generationDirAbs, generationPathRel, generationId, repoRoot }) {
  const queries = buildSiblingQueries(profile, RANKER_CONFIG, { indexPageId })
  const { candidates, degraded: discoveryDegraded, sources } = await discoverCandidates({ profile, queries, indexPageId, deps, signal })
  const stats = catalogStats(candidates)
  const { eligible, rejected: stage1Rejected } = rankSiblingCandidates({ profile, candidates, catalogStats: stats, config: RANKER_CONFIG })

  const { hydrated, failures: hydrationFailures, degraded: hydrationDegraded } = await hydrateShortlist({ eligible, generationDirAbs, deps })

  const { selected, rejected: stage2Rejected } = rerankHydratedCandidates({ profile, candidates: hydrated, catalogStats: stats, config: RANKER_CONFIG })
  const selectedIds = new Set(selected.map((s) => s.page_id))
  const artifacts = hydrated
    .filter((c) => selectedIds.has(c.page_id))
    .flatMap((c) => c._artifacts.map((a) => ({ ...a, path: toRepoRelative(repoRoot, a.path) })))

  const usableArtifactCount = artifacts.filter(isUsableMarkdownRow).length
  const outcome = decideOutcome({ sources, selectedCount: selected.length, usableArtifactCount })
  const failures = [...discoveryFailureRows(sources), ...hydrationFailures]

  return buildSiblingManifest({
    generation: baseGeneration({
      generationId,
      generationPathRel,
      indexPageId,
      profileHash,
      outcome,
      degraded: discoveryDegraded || hydrationDegraded,
    }),
    profile,
    ranking: { selected, rejected: [...stage1Rejected, ...stage2Rejected] },
    artifacts,
    failures,
  })
}
