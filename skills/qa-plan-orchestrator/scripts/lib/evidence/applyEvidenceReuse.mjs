// The I/O edge of evidence carry-forward. The policy — what may be reused and
// what must always be fetched again — is pure and lives in
// evidence/evidenceReuseContract.mjs.
//
// Used by the stratified backtest: five features re-run at one known version to
// establish a zero-point cohort. Re-fetching each feature's Jira issue, design doc
// and Figma capture on every pass measures the fetchers, not the pipeline being
// calibrated — and costs a supervised session's worth of wall clock per feature.
import { copyFile, mkdir, readdir } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'
import { fileExists } from '../../../../../lib/json-io.mjs'
import {
  REUSABLE_FAMILIES,
  buildReuseManifest,
  reusableArtifactPlan,
} from './evidenceReuseContract.mjs'

const fail = (code, detail) => { throw new Error(`${code}: ${detail}`) }

async function listNames(dir) {
  try {
    return new Set(await readdir(dir))
  } catch {
    return new Set()
  }
}

/**
 * I/O: resolve `latest` or an explicit run id against this feature's runs root.
 *
 * `latest` deliberately means "the newest OTHER run", not the `latest` pointer
 * file: that pointer is finalize-only, and a backtest source is very often a run
 * that never finalized — the 2026-07-27 pilot being the motivating example.
 */
async function resolveSourceRunDir({ runDir, sourceRef }) {
  const runsRoot = dirname(runDir)
  const selfId = basename(runDir)

  if (sourceRef !== 'latest') {
    if (sourceRef === selfId) {
      fail('EVIDENCE_REUSE_SELF_REFERENCE', `${sourceRef} is this run — a run cannot carry evidence forward from itself`)
    }
    const candidate = join(runsRoot, sourceRef)
    if (!(await fileExists(candidate))) {
      fail('EVIDENCE_REUSE_SOURCE_NOT_FOUND', `no run directory ${sourceRef} under ${runsRoot}`)
    }
    return candidate
  }

  const ids = [...await listNames(runsRoot)].filter((name) => name !== selfId && name !== 'latest').sort()
  if (ids.length === 0) {
    fail('EVIDENCE_REUSE_SOURCE_NOT_FOUND', `no earlier run under ${runsRoot} to carry evidence forward from`)
  }
  return join(runsRoot, ids[ids.length - 1])
}

// Never clobber. A target artifact that already exists came from this run (a
// resume, or a family that already ran), and this run's own evidence outranks a
// carried-forward copy.
async function copyIfAbsent(fromPath, toPath) {
  if (await fileExists(toPath)) return false
  await mkdir(dirname(toPath), { recursive: true })
  await copyFile(fromPath, toPath)
  return true
}

function reportPlan(sourceId, plan) {
  const reused = plan.families.filter((f) => f.satisfied).map((f) => f.family)
  const refetched = plan.families.filter((f) => !f.satisfied)
  console.log(reused.length > 0
    ? `[evidence] Carried forward from ${sourceId}: ${reused.join(', ')} (${plan.contextFiles.length} context artifact(s))`
    : `[evidence] Nothing carried forward from ${sourceId}`)
  for (const row of refetched) {
    console.log(`[evidence] Re-fetching ${row.family}: ${row.missing.length > 0 ? `source run is missing ${row.missing.join(', ')}` : 'not a reusable family'}`)
  }
  // Stated every time, not only when something is missing: an operator reading
  // this log must never have to infer that retrieval was left live.
  console.log('[evidence] Always re-fetched: github (change impact moves), sibling plans and wiki retrieval (under test)')
}

/**
 * I/O: copy the reusable families from a previous run of this feature into this
 * one, and stamp what happened onto `run` for the caller to persist.
 *
 * Families are all-or-nothing: a family whose source artifacts are incomplete is
 * re-fetched entirely, because a partial copy's gaps are indistinguishable from
 * real absences to every downstream gate.
 */
export async function applyEvidenceReuse({ featureId, runDir, sourceRef, run, families = REUSABLE_FAMILIES }) {
  const sourceRunDir = await resolveSourceRunDir({ runDir, sourceRef })
  const sourceId = basename(sourceRunDir)

  const plan = reusableArtifactPlan({
    featureId,
    families: [...families],
    sourceContextNames: await listNames(join(sourceRunDir, 'context')),
    sourceRootNames: await listNames(sourceRunDir),
  })

  for (const name of plan.contextFiles) {
    await copyIfAbsent(join(sourceRunDir, 'context', name), join(runDir, 'context', name))
  }
  for (const name of plan.rootFiles) {
    await copyIfAbsent(join(sourceRunDir, name), join(runDir, name))
  }

  reportPlan(sourceId, plan)

  const manifest = buildReuseManifest({ sourceRunId: sourceId, plan })
  run.evidence_reused_from = sourceId
  run.evidence_reuse = manifest
  return manifest
}
