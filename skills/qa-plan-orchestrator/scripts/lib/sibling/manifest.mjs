// Generation-scoped sibling manifest: build / validate / publish
// (spec §7, plan Task 12). `buildSiblingManifest` is pure; `validateSiblingManifest`
// reads (never writes) the filesystem to prove every recorded artifact is real;
// `publishSiblingGeneration` is the sole write edge and only writes after
// validation passes (lib/json-io.mjs's writeJsonAtomic — atomic rename).
import { createHash } from 'node:crypto'
import { readFile, realpath, stat } from 'node:fs/promises'
import { join, sep } from 'node:path'
import { canonicalize, sha256Hex } from './canonicalJson.mjs'
import { writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import {
  buildSelectedRow,
  countUsableArtifacts,
  decorateArtifactRow,
  isUsableMarkdownRow,
} from './manifestRows.mjs'

const SCHEMA_VERSION = 2

export function buildDisabledSiblingManifest({ modeSource = 'default', createdAt = new Date().toISOString() } = {}) {
  return {
    schema_version: 3,
    outcome: 'disabled',
    mode_source: modeSource,
    created_at: createdAt,
    generation_id: null,
    generation_path: null,
    selected: [],
    rejected: [],
    artifacts: [],
    failures: [],
    count: 0,
    usable_artifact_count: 0,
  }
}

// A manifest-declared 'used' outcome is only trustworthy when at least one
// usable Markdown artifact actually exists (spec §7 outcome semantics).
// Defense in depth: the caller (retrieve.mjs) is expected to already compute
// the correct outcome, but an impossible "used with nothing usable" state is
// downgraded here rather than published, mirroring the existing
// spineCompletenessContract.mjs RD-Q9 guard for the legacy v1 manifest.
function resolveOutcome(rawOutcome, usableArtifactCount) {
  if (rawOutcome === 'used' && usableArtifactCount === 0) return 'empty'
  return rawOutcome
}

// Pure builder (spec §7 manifest interfaces). `profile` is accepted for
// interface fidelity with spec §7's named signature even though every value
// the manifest actually persists is already folded into `generation.profile_hash`.
export function buildSiblingManifest({ generation, profile: _profile, ranking, artifacts, failures }) {
  const decoratedArtifacts = (artifacts || []).map(decorateArtifactRow)
  const selected = (ranking?.selected || []).map((candidate) => buildSelectedRow(candidate, decoratedArtifacts))
  const usableArtifactCount = countUsableArtifacts(decoratedArtifacts)

  return {
    schema_version: SCHEMA_VERSION,
    generation_id: generation.generation_id,
    generation_path: generation.generation_path,
    created_at: generation.created_at,
    index_page_id: generation.index_page_id,
    outcome: resolveOutcome(generation.outcome, usableArtifactCount),
    profile_hash: generation.profile_hash,
    ranker_version: generation.ranker_version,
    ranker_config_hash: generation.ranker_config_hash,
    degraded: Boolean(generation.degraded),
    selected,
    rejected: ranking?.rejected || [],
    artifacts: decoratedArtifacts,
    failures: failures || [],
    count: selected.length,
    usable_artifact_count: usableArtifactCount,
  }
}

// digest = sha256Hex(canonicalize(manifest_without_created_at)) (spec §7).
export function manifestDigest(manifest) {
  const { created_at: _createdAt, ...rest } = manifest
  return sha256Hex(canonicalize(rest))
}

function isRepoRelativePosixPath(path) {
  return typeof path === 'string' && path.length > 0 && !path.startsWith('/') && !path.includes('\\')
}

async function hashFile(absPath) {
  const content = await readFile(absPath)
  return { byteSize: content.length, sha256: createHash('sha256').update(content).digest('hex') }
}

async function checkArtifactOnDisk({ repoRoot, generationDirReal, artifact, errors }) {
  if (!isRepoRelativePosixPath(artifact.path)) {
    errors.push(`artifact ${artifact.artifact_id}: path "${artifact.path}" is not a repo-root-relative POSIX path`)
    return
  }
  let realArtifactPath
  try {
    realArtifactPath = await realpath(join(repoRoot, artifact.path))
  } catch {
    errors.push(`artifact ${artifact.artifact_id}: path "${artifact.path}" does not exist on disk`)
    return
  }
  const beneath = realArtifactPath === generationDirReal || realArtifactPath.startsWith(generationDirReal + sep)
  if (!beneath) {
    errors.push(`artifact ${artifact.artifact_id}: path "${artifact.path}" resolves outside its generation directory`)
    return
  }
  const { byteSize, sha256 } = await hashFile(realArtifactPath)
  if (byteSize !== artifact.byte_size) {
    errors.push(`artifact ${artifact.artifact_id}: byte_size mismatch (recorded ${artifact.byte_size}, actual ${byteSize})`)
  }
  if (sha256 !== artifact.sha256) {
    errors.push(`artifact ${artifact.artifact_id}: sha256 mismatch (recorded ${artifact.sha256}, actual ${sha256})`)
  }
}

// artifact_id <-> row bijection: no duplicate artifact_id in artifacts[], and
// every selected[].artifact_ids entry resolves to exactly one usable Markdown row.
function checkArtifactIdBijection(manifest, errors) {
  const byId = new Map()
  for (const artifact of manifest.artifacts || []) {
    if (byId.has(artifact.artifact_id)) errors.push(`duplicate artifact_id "${artifact.artifact_id}" in artifacts[]`)
    byId.set(artifact.artifact_id, artifact)
  }
  for (const row of manifest.selected || []) {
    for (const id of row.artifact_ids || []) {
      const match = byId.get(id)
      if (!match) {
        errors.push(`selected page ${row.page_id} names artifact_id "${id}" with no matching artifacts[] row`)
      } else if (!isUsableMarkdownRow(match)) {
        errors.push(`selected page ${row.page_id} names artifact_id "${id}" which is not a usable Markdown artifact`)
      }
    }
  }
}

const EXPECTED_PIN_KEYS = ['profile_hash', 'ranker_version', 'ranker_config_hash', 'index_page_id']

function checkExpectedPins(manifest, expected, errors) {
  for (const key of EXPECTED_PIN_KEYS) {
    if (expected?.[key] !== undefined && manifest[key] !== expected[key]) {
      errors.push(`expected ${key} "${expected[key]}" but manifest has "${manifest[key]}"`)
    }
  }
}

// Reads (never writes) the filesystem to prove every declared artifact is
// real: repo-root-relative POSIX path, resolves beneath generation_path after
// symlink resolution, and matches its recorded byte_size + sha256 (spec §7).
export async function validateSiblingManifest({ manifest, repoRoot, expected }) {
  const errors = []
  checkExpectedPins(manifest, expected, errors)
  checkArtifactIdBijection(manifest, errors)

  if (!isRepoRelativePosixPath(manifest.generation_path)) {
    errors.push(`generation_path "${manifest.generation_path}" is not a repo-root-relative POSIX path`)
  } else {
    try {
      const generationDirReal = await realpath(join(repoRoot, manifest.generation_path))
      for (const artifact of manifest.artifacts || []) {
        await checkArtifactOnDisk({ repoRoot, generationDirReal, artifact, errors })
      }
    } catch {
      errors.push(`generation_path "${manifest.generation_path}" does not exist on disk`)
    }
  }

  return { ok: errors.length === 0, errors, digest: manifestDigest(manifest) }
}

// Sole write edge: validates first, writes `_fetch.json` atomically only on
// success (spec §7 — "Write `_fetch.json`... only after every selected
// artifact and failure record is durable"). Throws on validation failure;
// callers (runSiblingRetrieval) are responsible for never propagating that
// throw to their own caller (spec §7/§13 "never throws").
export async function publishSiblingGeneration({ manifest, manifestPath, repoRoot, expected }) {
  const { ok, errors, digest } = await validateSiblingManifest({ manifest, repoRoot, expected })
  if (!ok) {
    throw new Error(`publishSiblingGeneration: manifest failed validation:\n  - ${errors.join('\n  - ')}`)
  }
  await writeJsonAtomic(manifestPath, manifest)
  return { digest }
}
