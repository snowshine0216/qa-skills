// Shared fixture builders + harness helpers for the phase2_5-integration
// suite (plan 2026-07-16 v5, Item 6.3). Every helper here is the SAME
// direct-call, pre-seeded-file technique
// skills/qa-plan-orchestrator/scripts/test/runPhase2_5.test.mjs and
// scripts/test/ensureCapabilityEvidence.test.mjs already demonstrate: write
// task.json/run.json/coverage_spine.json/context/* directly to a mkdtempSync
// run dir (simulating "the resolver/draft-agent already ran and wrote its
// output"), then call the production entry point (runPhase2_5 / runRefine)
// directly. No live agent, no SPAWN_BRIDGE=orchestrator dispatch is ever
// reached because every output file a dispatch would produce is already on
// disk before the production function runs.
//
// CRITICAL (Task 4, docs/2026-07-17-capability-evidence-acquisition/plan.md):
// capability fetch flipped from opt-in to ON BY DEFAULT — an unset
// FQPO_ENABLE_CAPABILITY_FETCH now means resolveCapabilityFetchExecFile()
// returns a REAL spawnSync AND resolveCapabilityFetchConfluenceConfig() reads
// REAL ~/.confluence-cli/config.json credentials the instant a scenario's
// decision is capability_applicability=required (regardless of whether that
// scenario ever reaches the fetch stage — both resolvers run unconditionally
// at the runPhase2_5/refine entry point before the stage is even known). So
// buildEnv() below ALWAYS sets FQPO_ENABLE_CAPABILITY_FETCH: '0' as its base
// — every scenario in this suite must stay offline by construction. Scenarios
// that need a "fetch already happened" state pre-seed the manifest/draft
// files directly instead of ever triggering a fetch. Scenario 21 (Task 7) is
// the one documented exception: it drives the REAL runCapabilityFetch offline
// by calling ensureCapabilityEvidence directly with injected
// execFile/fetchImpl/lookup fakes, which never touches
// resolveCapabilityFetchExecFile/resolveCapabilityFetchConfluenceConfig (the
// two functions this flag actually gates) — so it stays exempt from the "no
// scenario ever triggers a fetch" rule without weakening the flag's
// enforcement below.
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve as pathResolve } from 'node:path'
import { createHash } from 'node:crypto'
import { resolveParityMapDir } from '../../../scripts/lib/capability/parityMapStore.mjs'
import { deriveCapabilitySlug } from '../../../scripts/lib/capability/capabilityFetchRunner.mjs'

// ---- committed-dir safety (hard check, not just convention) ---------------

export const COMMITTED_PARITY_MAP_DIR = resolveParityMapDir({})

// Every scenario builds its shard dir through this function — it is the ONE
// place a resolved FQPO_PARITY_MAP_DIR is ever handed to production code, and
// it refuses outright if that dir ever resolves to the committed one. A
// scenario can never accidentally point at the real shards even via a typo,
// because mkdtempSync always mints a fresh unique path — this is defense in
// depth for the invariant the run-eval.mjs digest check independently proves.
export function freshMapDir(prefix = 'p25it-map-') {
  const dir = mkdtempSync(join(tmpdir(), prefix))
  assertNotCommittedMapDir(dir)
  return dir
}

export function assertNotCommittedMapDir(mapDir) {
  if (pathResolve(mapDir) === pathResolve(COMMITTED_PARITY_MAP_DIR)) {
    throw new Error(
      `PHASE2_5_INTEGRATION_UNSAFE_MAP_DIR: resolved FQPO_PARITY_MAP_DIR (${mapDir}) equals the ` +
      `COMMITTED shard dir (${COMMITTED_PARITY_MAP_DIR}) — refusing to run any scenario against it.`,
    )
  }
}

export function freshKnowledgeDir(prefix = 'p25it-knowledge-') {
  return mkdtempSync(join(tmpdir(), prefix))
}

export function freshRunBase(prefix = 'p25it-run-') {
  return mkdtempSync(join(tmpdir(), prefix))
}

// Builds the env object EVERY production call in this suite must use — always
// injects FQPO_PARITY_MAP_DIR (never the default) and always forces
// FQPO_ENABLE_CAPABILITY_FETCH to '0', plus whatever else the scenario needs
// (KNOWLEDGE_DIR, FQPO_FEATURE_TYPE, ...). Mirrors runPhase2_5.test.mjs's own
// `env()` helper and its documented rationale.
//
// Both invariants are ENFORCED, not merely defaulted — `extra` is spread
// before them, and an attempt to override the fetch flag throws
// (assertCapabilityFetchDisabled), exactly like assertNotCommittedMapDir does
// for the shard dir. No scenario in this suite is PERMITTED to want the live
// lane: this eval runs under plain `node`, so the vitest setup file
// (test-setup/capability-fetch-isolation.mjs) never reaches it and this '0' is
// its ONLY protection against live network + real ~/.confluence-cli reads.
export function assertCapabilityFetchDisabled(extra) {
  const requested = extra.FQPO_ENABLE_CAPABILITY_FETCH
  if (requested !== undefined && String(requested) !== '0') {
    throw new Error(
      `PHASE2_5_INTEGRATION_UNSAFE_CAPABILITY_FETCH: a scenario asked for ` +
      `FQPO_ENABLE_CAPABILITY_FETCH=${JSON.stringify(String(requested))} — refusing. This eval must stay ` +
      `offline/deterministic; the capability-fetch lane is ON by default (Task 4) and this suite runs ` +
      `outside vitest, so buildEnv's '0' is its only backstop against live network + real credential reads. ` +
      `A scenario that needs "a fetch already happened" pre-seeds the manifest/draft files instead — the ` +
      `one documented exception (scenario 21) drives the real fetch offline via injected ` +
      `execFile/fetchImpl/lookup fakes instead of this flag, so it still keeps this flag at '0'.`,
    )
  }
}

export function buildEnv(mapDir, extra = {}) {
  assertNotCommittedMapDir(mapDir)
  assertCapabilityFetchDisabled(extra)
  return { FQPO_PARITY_MAP_DIR: mapDir, ...extra, FQPO_ENABLE_CAPABILITY_FETCH: '0' }
}

// ---- run-dir state ----------------------------------------------------

export function makeRunDir(base, featureId, taskOverrides = {}) {
  const runDir = join(base, featureId)
  mkdirSync(runDir, { recursive: true })
  writeFileSync(join(runDir, 'task.json'), JSON.stringify({ feature_id: featureId, current_phase: 'phase_2_artifact_index', ...taskOverrides }, null, 2))
  writeFileSync(join(runDir, 'run.json'), JSON.stringify({ run_id: featureId }, null, 2))
  return runDir
}

export function readTask(runDir) {
  return JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
}

export function readSpine(runDir) {
  return JSON.parse(readFileSync(join(runDir, 'coverage_spine.json'), 'utf8'))
}

export function writeSpine(runDir, spine) {
  writeFileSync(join(runDir, 'coverage_spine.json'), JSON.stringify(spine, null, 2))
}

export function spineExists(runDir) {
  return existsSync(join(runDir, 'coverage_spine.json'))
}

// ---- parity-map shard fixtures ---------------------------------------

export function writeShard(mapDir, featureId, entry) {
  mkdirSync(mapDir, { recursive: true })
  writeFileSync(join(mapDir, `${featureId}.json`), JSON.stringify({ schema_version: 1, feature_key: featureId, entry }, null, 2))
}

export function readShardRaw(mapDir, featureId) {
  const path = join(mapDir, `${featureId}.json`)
  return existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : null
}

// ---- taxonomy / spine template shared by every "consumes the article"
// and "not-applicable" fixture spine ------------------------------------

export const AXIS_DISPOSITIONS = [
  { axis: 'data-type', disposition: 'not-applicable', reason: 'fixture' },
  { axis: 'object-type', disposition: 'not-applicable', reason: 'fixture' },
  { axis: 'structure-permutation', disposition: 'not-applicable', reason: 'fixture' },
  { axis: 'render-mode', disposition: 'not-applicable', reason: 'fixture' },
  { axis: 'settings-persistence', disposition: 'not-applicable', reason: 'fixture' },
  { axis: 'platform-leg', disposition: 'not-applicable', reason: 'fixture' },
]

export const PLATFORM_MATRIX = [{ token: 'Library-Report', modes: ['authoring'], def: 'd' }]

// A spine that never touches the capability lane — used by not-applicable /
// net-new scenarios.
export function baseSpineNotApplicable(featureId) {
  return {
    feature_key: featureId,
    dimensions: [],
    platform_matrix: PLATFORM_MATRIX,
    taxonomy_dispositions: AXIS_DISPOSITIONS,
  }
}

// A spine carrying exactly one dimension that CORRECTLY cites+consumes the
// shared fixture article's `grid-metric-position` stanza (values Top|Bottom,
// axes: '-', so no per-axis expansion complicates the id match). Satisfies
// v2 taxonomy completeness via AXIS_DISPOSITIONS.
export function baseSpineConsuming(featureId, slug, { stanzaId = STANZA_ID, values = ['Top'] } = {}) {
  return {
    feature_key: featureId,
    dimensions: [{ id: stanzaId, values, source: `capability:${slug}#${stanzaId}`, status: 'confirmed' }],
    platform_matrix: PLATFORM_MATRIX,
    taxonomy_dispositions: AXIS_DISPOSITIONS,
  }
}

// A spine carrying a dimension whose capability token does not validly
// consume anything (wrong id, or values outside the stanza) — for scenarios
// asserting CAPABILITY_PROVENANCE_INVALID.
export function baseSpineInvalidToken(featureId, slug, { stanzaId = STANZA_ID } = {}) {
  return {
    feature_key: featureId,
    dimensions: [{ id: 'unrelated-dimension', values: ['fabricated'], source: `capability:${slug}#${stanzaId}`, status: 'confirmed' }],
    platform_matrix: PLATFORM_MATRIX,
    taxonomy_dispositions: AXIS_DISPOSITIONS,
  }
}

// ---- capability article / draft-adoption fixtures ---------------------
// Reuses the EXACT reference/stanza vocabulary already proven in
// scripts/test/ensureCapabilityEvidence.test.mjs (grid-metric-position /
// Top|Bottom, artifact text mentioning "grid metric position ... Top and
// Bottom placement") rather than inventing a new one — that fixture is
// independently verified to satisfy every capabilityDraftPersist.mjs
// grounding rule (receipt tokens, evidence-binding spans, stopword-token
// overlap).

export const STANZA_ID = 'grid-metric-position'
export const REFERENCE = 'Developer Report Editor > Data > Sorting'
export const SLUG = deriveCapabilitySlug(REFERENCE)

export const sha256 = (text) => createHash('sha256').update(text, 'utf8').digest('hex')

const ARTIFACT_TEXT = [
  '# Advanced Sorting',
  '',
  'The grid metric position control offers Top and Bottom placement for row and column sorts.',
  'Sorting supports 1, 2, or 3 attributes on the rows axis in the worked example.',
].join('\n')

// A directly-authored (never-fetched) article — used for "mapped, already
// reviewed/draft local article" scenarios. Same shape validateCapabilityDraft
// expects, minus any receipt grounding (not needed off the draft-adoption
// lane — a local article is trusted by its committed/reviewed state, not by
// re-running grounding on it).
export function buildLocalArticleText({ slug = SLUG, status = 'reviewed', stanzaId = STANZA_ID, values = ['Top', 'Bottom'], sourceLabel = 'kb:fixture', unconfirmed = [] } = {}) {
  return [
    '---',
    'title: Capability Matrix — Fixture',
    'type: domain',
    'tags: [capability-matrix, fixture]',
    `source: legacy-capability-research/${slug}`,
    `status: ${status}`,
    '---',
    '',
    'Fixture capability matrix article for benchmark scenarios.',
    '',
    '## Capability matrix',
    '',
    '```',
    [`id: ${stanzaId}`, `values: ${values.join(' | ')}`, 'axes: -', `source: ${sourceLabel}`].join('\n'),
    '```',
    '',
    '## Unconfirmed',
    '',
    ...unconfirmed.map((u) => `- id: ${u}`),
    '',
  ].join('\n')
}

export function writeLocalArticle(knowledgeDir, opts = {}) {
  const slug = opts.slug || SLUG
  const domainDir = join(knowledgeDir, 'domain')
  mkdirSync(domainDir, { recursive: true })
  const articlePath = join(domainDir, `${slug}.md`)
  writeFileSync(articlePath, buildLocalArticleText({ slug, ...opts }))
  return articlePath
}

// A "resolver/agent already produced this" DRAFT article — same grounding
// shape scripts/test/ensureCapabilityEvidence.test.mjs's buildDraftText uses.
export function buildDraftText({ status = 'reviewed', slug = SLUG, sourceToken = `receipt:att-2#att-2`, assertionSpan = 'The grid metric position control offers Top and Bottom placement', stanzaId = STANZA_ID, values = ['Top', 'Bottom'] } = {}) {
  const frontmatter = [
    'title: Capability Matrix — Test',
    'type: domain',
    'tags: [capability-matrix, test]',
    `source: legacy-capability-research/${slug}`,
    `status: ${status}`,
  ].join('\n')
  return [
    `---\n${frontmatter}\n---`,
    '',
    'Body text for the article.',
    '',
    '## Capability matrix',
    '',
    '```',
    [`id: ${stanzaId}`, `values: ${values.join(' | ')}`, 'axes: -', `source: ${sourceToken}`].join('\n'),
    '```',
    '',
    '## Unconfirmed',
    '',
    '',
    '## Evidence bindings',
    '',
    '| stanza_id | value | receipt_token | assertion_span |',
    '| --- | --- | --- | --- |',
    ...values.map((v) => `| ${stanzaId} | ${v} | ${sourceToken} | ${assertionSpan} |`),
    '',
  ].join('\n')
}

export function fetchRootFor(runDir, featureId) { return join(runDir, 'context', `capability_fetch_${featureId}`) }
export function manifestPathFor(runDir, featureId) { return join(runDir, 'context', `capability_fetch_manifest_${featureId}.json`) }
export function draftPathFor(runDir, featureId) { return join(runDir, 'context', `capability_matrix_draft_${featureId}.md`) }

export const okExportAttempt = (overrides = {}) => ({
  attempt_id: 'att-2', tool: 'confluence-export', argv: ['confluence', 'export', '424242'],
  started_at: 't0', finished_at: 't1', exit_code: 0, status: 'ok', query_or_url: '424242',
  result_urls: [], effective_url: null, artifact_id: 'att-2',
  artifact: 'att-2-confluence-424242.page.md', artifact_sha256: sha256(ARTIFACT_TEXT),
  ...overrides,
})

export const tavilyAttempt = (overrides = {}) => ({
  attempt_id: 'att-3', tool: 'tavily', argv: ['node', 'search.mjs'],
  started_at: 't0', finished_at: 't1', exit_code: 0, status: 'ok', query_or_url: REFERENCE,
  result_urls: ['https://community.strategy.com/x'], effective_url: null, artifact_id: 'att-3',
  artifact: 'att-3-tavily.md', artifact_sha256: sha256('tavily excerpt'),
  ...overrides,
})

// Writes both the fetch manifest AND its artifact bytes into runDir/context —
// this simulates "the orchestrator's fetch generation already ran" without
// ever invoking runCapabilityFetch/execFile.
export function writeManifestFixture(runDir, featureId, { attempts, artifactFilename = 'att-2-confluence-424242.page.md', artifactText = ARTIFACT_TEXT, reference = REFERENCE } = {}) {
  const fetchRoot = fetchRootFor(runDir, featureId)
  mkdirSync(fetchRoot, { recursive: true })
  writeFileSync(join(fetchRoot, artifactFilename), artifactText)
  const contextDir = join(runDir, 'context')
  mkdirSync(contextDir, { recursive: true })
  const manifest = { schema_version: 1, owner: 'orchestrator', reference, attempts }
  writeFileSync(manifestPathFor(runDir, featureId), JSON.stringify(manifest, null, 2))
  return manifest
}

export function writeDraft(runDir, featureId, opts = {}) {
  mkdirSync(join(runDir, 'context'), { recursive: true })
  writeFileSync(draftPathFor(runDir, featureId), buildDraftText(opts))
}

// ---- refine fixtures ---------------------------------------------------

export const BASELINE_REFINE_PLAN = [
  'Plan',
  '- Cat',
  '    - Sub',
  '        - <P1> Existing scenario A',
  '            - step one',
].join('\n')

export function hashOf(content) {
  return createHash('sha256').update(Buffer.from(content)).digest('hex')
}

// Seeds a full --refine run dir: qa_plan_final.md, jira context, task.json,
// run.json, and (unless `withEvidenceManifest:false`) a refine_evidence_manifest.json
// that DELIBERATELY omits every context/coverage_spine hash, so the run is
// NEVER a REFINE_NOOP by construction (every scenario that needs an actual
// REFINE_NOOP builds its own manifest explicitly instead).
export function seedRefineRunDir(base, featureId, { taskOverrides = {}, plan = BASELINE_REFINE_PLAN, priorSpine = null, withEvidenceManifest = false, jiraContent = '# Jira Issue\n\nsummary' } = {}) {
  const runDir = join(base, featureId)
  mkdirSync(join(runDir, 'context'), { recursive: true })
  writeFileSync(join(runDir, 'context', `jira_issue_${featureId}.md`), jiraContent)
  writeFileSync(join(runDir, 'qa_plan_final.md'), plan)
  writeFileSync(join(runDir, 'task.json'), JSON.stringify({ feature_id: featureId, ...taskOverrides }, null, 2))
  writeFileSync(join(runDir, 'run.json'), JSON.stringify({ run_id: featureId }, null, 2))
  if (priorSpine) writeSpine(runDir, priorSpine)
  if (withEvidenceManifest) {
    const hashes = { [`context/jira_issue_${featureId}.md`]: hashOf(jiraContent) }
    if (priorSpine) hashes['coverage_spine.json'] = hashOf(JSON.stringify(priorSpine, null, 2))
    writeFileSync(join(runDir, 'refine_evidence_manifest.json'), JSON.stringify({ hashes }, null, 2))
  }
  return runDir
}

// Refine's attachAccounting step only re-attaches source_accounting when the
// spine ALREADY carries a spine_contract_version stamp (carried forward from
// the prior/stale spine) — an unstamped prior spine is "grandfathered" and
// stays source_accounting-less even after a refine round (see
// runPhase2_5.test.mjs's "(c) existing grandfathered pre-002 fixture" case).
// Every refine scenario in THIS suite wants the v2 source_accounting/
// consumption machinery actually exercised, so its prior spine is always
// stamped via this helper (mirrors refine.spineResolve.test.mjs's
// STALE_SPINE_V2 fixture).
export function withV2Stamp(spine) {
  return { ...spine, spine_contract_version: 2 }
}

export function writeRefineSpineResolution(runDir, spine) {
  writeFileSync(join(runDir, 'refine_spine_resolution.json'), JSON.stringify(spine, null, 2))
}

export function writeRefineDispositions(runDir, dispositions) {
  writeFileSync(join(runDir, 'refine_dispositions.json'), JSON.stringify({ dispositions }, null, 2))
}

export const NO_CHANGE_DISPOSITIONS = [
  { scenario_title: '<P1> Existing scenario A', disposition: 'no-change', reason: 'evidence does not touch it' },
]

// ---- console / process.exit capture -----------------------------------

class ExitSignal extends Error {
  constructor(code) {
    super(`EXIT_${code}`)
    this.code = code
  }
}

// Runs `fn` with console.log/warn/error AND process.exit both intercepted —
// process.exit throws an internal ExitSignal instead of terminating this
// process (mirrors runPhase2_5.test.mjs's own
// `vi.spyOn(process, 'exit').mockImplementation(...)` pattern, hand-rolled
// since this runner is plain Node, not vitest). Returns ONE unified shape:
//   { ok, exited, exitCode, value, error, logs, warns, errors }
// `ok` is true whenever nothing propagated as an unexpected exception —
// which includes the halt-via-process.exit case (`exited:true`). A genuine
// thrown production error (e.g. PHASE_2_5_INVALID_SPINE) sets `ok:false` and
// `error`. Every scenario in this suite runs its production call through
// this ONE helper so console noise never leaks into the gate table and every
// halt/throw is captured, never crashes run-eval.mjs itself.
//
// SAFETY NET (defense in depth, on top of every scenario pre-seeding every
// output a dispatch would produce): `runSingleAgent` -> `resolveBridge()`
// (lib/spawn-bridge.mjs) reads `process.env.SPAWN_BRIDGE` directly — NEVER
// the `env` object callers pass to runPhase2_5/runRefine (the exact footgun
// runPhase2_5.test.mjs's own comment calls out). Left unset, `resolveBridge`
// auto-detects and would happily shell out to a REAL `claude` CLI if a
// dispatch were ever (erroneously) reached. This helper unconditionally
// forces `SPAWN_BRIDGE=orchestrator` for the duration of `fn()` — orchestrator
// mode's dispatch path only writes a manifest file and throws
// OrchestratorSpawnSignal as control flow; it NEVER shells out. If a
// scenario's pre-seeding has a bug and dispatch is genuinely reached, this
// makes that a loud, catchable `ok:false` failure here instead of a live
// agent call.
export async function runCaptured(fn) {
  const logs = []
  const warns = []
  const errors = []
  const origLog = console.log
  const origWarn = console.warn
  const origError = console.error
  const origExit = process.exit
  const priorBridge = process.env.SPAWN_BRIDGE
  console.log = (...args) => logs.push(args.map(String).join(' '))
  console.warn = (...args) => warns.push(args.map(String).join(' '))
  console.error = (...args) => errors.push(args.map(String).join(' '))
  process.exit = (code) => { throw new ExitSignal(code) }
  process.env.SPAWN_BRIDGE = 'orchestrator'
  try {
    const value = await fn()
    return { ok: true, exited: false, exitCode: null, value, error: null, logs, warns, errors }
  } catch (error) {
    if (error instanceof ExitSignal) {
      return { ok: true, exited: true, exitCode: error.code, value: undefined, error: null, logs, warns, errors }
    }
    return { ok: false, exited: false, exitCode: null, value: undefined, error, logs, warns, errors }
  } finally {
    console.log = origLog
    console.warn = origWarn
    console.error = origError
    process.exit = origExit
    if (priorBridge === undefined) delete process.env.SPAWN_BRIDGE
    else process.env.SPAWN_BRIDGE = priorBridge
  }
}

// runRefine (unlike runPhase2_5) reads process.env directly rather than
// accepting an injected env param — this patches process.env for the
// duration of `fn`, restoring the exact prior value (including deleting keys
// that were absent before) afterward regardless of success/failure.
export async function withProcessEnv(patch, fn) {
  const keys = Object.keys(patch)
  const prior = Object.fromEntries(keys.map((k) => [k, process.env[k]]))
  Object.assign(process.env, patch)
  try {
    return await fn()
  } finally {
    for (const k of keys) {
      if (prior[k] === undefined) delete process.env[k]
      else process.env[k] = prior[k]
    }
  }
}
