// Stage 4.5 test-object decisions gate. Pure evaluation first; the I/O wrapper
// never changes user_plan_approval status (CI-4) and never re-blocks a
// completed/skipped approval (XS-5). JSON wins over an edited .md; defaults
// from the manifest are evaluated in memory and never written (XS-3).
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { JSON_PARSE_CODE, readJson, writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { KNOWN_DECISIONS, testObjectManifestDigest } from '../object-provisioning/testObjectManifest.mjs'
import {
  TEST_OBJECTS_DECISION_INVALID,
  decisionsDifferFromDefaults,
  parseTestObjectDecisions,
} from '../object-provisioning/testObjectManifestMd.mjs'
import { spawnSignal } from './spawnSignal.mjs'

const MANIFEST_JSON = 'test_objects_manifest.json'
const MANIFEST_MD = 'test_objects_manifest.md'
const DECISIONS_JSON = 'test_objects_decisions.json'
const SPAWN_MANIFEST = 'spawn_manifest_test_objects.json'
const TERMINAL = new Set(['completed', 'skipped'])

const invalid = (message) => Object.assign(new Error(message), { code: TEST_OBJECTS_DECISION_INVALID })

const defaultsFromRows = (manifest) => ({
  schema_version: 1,
  manifest_sha256: testObjectManifestDigest(manifest),
  decided_by: 'default',
  decided_at: null,
  decisions: (manifest.rows ?? []).map((row) => ({ alias: row.alias, decision: row.decision })),
})

function assertDecisionsDocument(decisionsJson) {
  if (decisionsJson?.schema_version !== 1 || !Array.isArray(decisionsJson.decisions)) {
    throw invalid('test_objects_decisions.json is not a qbt-test-objects-decisions/v1 document')
  }
  for (const entry of decisionsJson.decisions) {
    if (!KNOWN_DECISIONS.includes(entry?.decision)) {
      throw invalid(`${entry?.alias ?? '(no alias)'}: decision '${entry?.decision}' is not one of ${KNOWN_DECISIONS.join(', ')}`)
    }
  }
}

function resolveDecisions({ manifest, decisionsJson, manifestMd }) {
  if (decisionsJson != null) {
    assertDecisionsDocument(decisionsJson)
    return { decisions: decisionsJson, persist: false }
  }
  if (manifestMd) {
    const parsed = parseTestObjectDecisions(manifestMd, manifest)
    return decisionsDifferFromDefaults(parsed, manifest)
      ? { decisions: parsed, persist: true }
      : { decisions: defaultsFromRows(manifest), persist: false }
  }
  return { decisions: defaultsFromRows(manifest), persist: false }
}

const unresolvedAliases = (decisions) =>
  (decisions?.decisions ?? []).filter((entry) => entry.decision === 'unresolved').map((entry) => entry.alias)

/** Pure: absent / resolved / blocked for one manifest plus optional operator input. */
export function evaluateDecisionsGate({ manifest, decisionsJson, manifestMd }) {
  if (manifest == null) return { gate: 'absent' }
  const { decisions, persist } = resolveDecisions({ manifest, decisionsJson, manifestMd })
  if (decisions.manifest_sha256 !== testObjectManifestDigest(manifest)) {
    return { gate: 'blocked', code: 'TEST_OBJECTS_DECISIONS_STALE', unresolved: [], persist, decisions }
  }
  const unresolved = unresolvedAliases(decisions)
  if (unresolved.length > 0) {
    return { gate: 'blocked', code: 'TEST_OBJECTS_UNRESOLVED', unresolved, persist, decisions }
  }
  return { gate: 'resolved', decisions, persist }
}

async function readTextOrNull(path) {
  try {
    return await readFile(path, 'utf8')
  } catch (error) {
    if (error.code === 'ENOENT') return null
    throw error
  }
}

async function readDecisionsJson(path) {
  try {
    return await readJson(path, null)
  } catch (error) {
    if (error.code === JSON_PARSE_CODE) throw invalid(error.message)
    throw error
  }
}

function withoutBlockCode(state) {
  const stage = state.task.stages.user_plan_approval
  if (!Object.hasOwn(stage ?? {}, 'block_code')) return state
  const { block_code: _dropped, ...rest } = stage
  return { ...state, task: { ...state.task, stages: { ...state.task.stages, user_plan_approval: rest } } }
}

function withBlockCode(state, code) {
  const stage = state.task.stages.user_plan_approval
  return {
    ...state,
    task: { ...state.task, stages: { ...state.task.stages, user_plan_approval: { ...stage, block_code: code } } },
  }
}

async function persistIfNeeded(runDir, result) {
  if (result.persist !== true) return
  await writeJsonAtomic(join(runDir, DECISIONS_JSON), { ...result.decisions, decided_by: 'operator' })
}

async function blockApproval({ state, runDir, saveState, code, unresolved }) {
  const manifestPath = join(runDir, SPAWN_MANIFEST)
  await writeJsonAtomic(manifestPath, {
    type: 'test_objects_decision',
    code,
    unresolved_aliases: unresolved,
    manifest_md_path: join(runDir, MANIFEST_MD),
    manifest_json_path: join(runDir, MANIFEST_JSON),
    decisions_path: join(runDir, DECISIONS_JSON),
    iteration: state.task.user_plan_approval_iteration ?? 0,
  })
  await saveState(withBlockCode(state, code))
  throw spawnSignal(manifestPath)
}

async function clearResolvedBlock(state, saveState) {
  const next = withoutBlockCode(state)
  if (next === state) return state
  await saveState(next)
  return next
}

/** Thin I/O: read artifacts, persist operator md edits, spawn or pass through. */
export async function runTestObjectDecisionsGate({ state, runDir, saveState }) {
  if (TERMINAL.has(state.task.stages?.user_plan_approval?.status)) return state

  const manifest = await readJson(join(runDir, MANIFEST_JSON), null)
  if (manifest == null) return clearResolvedBlock(state, saveState)

  const result = evaluateDecisionsGate({
    manifest,
    decisionsJson: await readDecisionsJson(join(runDir, DECISIONS_JSON)),
    manifestMd: await readTextOrNull(join(runDir, MANIFEST_MD)),
  })
  await persistIfNeeded(runDir, result)
  if (result.gate === 'blocked') {
    await blockApproval({ state, runDir, saveState, code: result.code, unresolved: result.unresolved })
  }
  return clearResolvedBlock(state, saveState)
}
