// skills/qa-browser-test/scripts/lib/object-provisioning/zeroFindingsPrompt.mjs
// The Stage-5 findings prompt: when every object is already terminal but some
// object committed zero findings without declaring `nothing_durable`, re-dispatch
// to ask for them rather than closing the stage. Extracted from
// objectCreationStage.mjs's runObjectCreation, which inlined the manifest
// document inside the no-pending branch and kept the meta scan as a private
// module-level helper.
import { join } from 'node:path'
import { readJson, writeJson } from '../../../../../lib/json-io.mjs'
import { spawnSignal } from '../pipeline/spawnSignal.mjs'

/** Pure: an object that committed no findings and did not declare there were none to commit. */
export function isZeroFindingMeta(meta) {
  return meta.findings_captured === 0 && meta.nothing_durable !== true
}

/**
 * Pure: where a zero-finding object's result lives.
 *
 * Deliberately asymmetric, and pinned as such: `result_path` is RUN-RELATIVE
 * (per-unit rework — `objects/<name>/result.md`) and is joined onto runDir,
 * while the legacy `object_result_path` was already written absolute and is
 * returned as-is. Joining both would corrupt every legacy path.
 */
export function zeroFindingResultPath(runDir, meta) {
  return meta.result_path ? join(runDir, meta.result_path) : (meta.object_result_path ?? null)
}

/**
 * Pure: the zero-finding entries among `namedMetas` ({ name, meta }, meta
 * nullable), in input order — the transform half of collectZeroFindingObjectEntries.
 */
export function selectZeroFindingEntries(runDir, namedMetas) {
  return namedMetas
    .filter(({ meta }) => Boolean(meta) && isZeroFindingMeta(meta))
    .map(({ name, meta }) => ({ object_name: name, object_result_path: zeroFindingResultPath(runDir, meta) }))
}

/**
 * Pure: the findings_prompt spawn manifest.
 *
 * `result_path` and `object_result_path` are aliases carrying the SAME value —
 * a consumer reading either field gets the same answer, and a null path is
 * emitted as an explicit null rather than an absent key.
 */
export function buildFindingsPromptManifest(zeroEntries) {
  return {
    type: 'findings_prompt',
    scope: 'stage_5_objects',
    items: zeroEntries.map((e) => ({
      object_name: e.object_name,
      result_path: e.object_result_path,
      object_result_path: e.object_result_path,
    })),
  }
}

// I/O: per-unit rework — meta lives at objects/<name>/meta.json. Falls back to the
// legacy flat object_meta_<name>.json, which is read ONLY when the canonical one is
// absent, so a stale legacy file beside a canonical container can never win.
async function readObjectMeta(runDir, name) {
  return (await readJson(join(runDir, 'objects', name, 'meta.json'), null))
    || (await readJson(join(runDir, `object_meta_${name}.json`), null))
}

export async function collectZeroFindingObjectEntries(runDir, allItems) {
  const namedMetas = []
  for (const item of allItems) {
    namedMetas.push({ name: item.name, meta: await readObjectMeta(runDir, item.name) })
  }
  return selectZeroFindingEntries(runDir, namedMetas)
}

/**
 * Effect: throws spawnSignal when at least one already-terminal object owes
 * findings. Returns normally — letting the caller close the stage — when the
 * prompt env flag is off or nothing is owed.
 */
export async function dispatchZeroFindingsPrompt(runDir, allItems) {
  if (process.env.QA_BROWSER_PROMPT_ON_MISSING_FINDINGS !== '1') return
  const zeroEntries = await collectZeroFindingObjectEntries(runDir, allItems)
  if (zeroEntries.length === 0) return

  const manifestPath = join(runDir, 'spawn_manifest_findings_prompt_objects.json')
  await writeJson(manifestPath, buildFindingsPromptManifest(zeroEntries))
  throw spawnSignal(manifestPath)
}
