// Scenario 21 (Task 7, docs/2026-07-17-capability-evidence-acquisition/
// plan.md): the ACQUISITION PATH -- the coverage every other scenario in this
// suite deliberately skips. Per the README's "Split from the live canary":
// scenarios 1-20 all pre-seed context/capability_fetch_manifest_<KEY>.json +
// context/capability_matrix_draft_<KEY>.md directly, simulating "the fetch
// already ran" -- NONE of them ever drives runCapabilityFetch itself. This
// scenario is the one exception: it replays CANNED Confluence/Tavily/HTTP
// responses through the REAL fetch adapters -- research -> receipts -> draft
// -> validate -> publish -> shard write-back -- fully offline, no network, no
// live subprocess.
//
// WHY THIS CALLS ensureCapabilityEvidence DIRECTLY, NOT runPhase2_5 (unlike
// every other scenario here): runPhase2_5.mjs / refine.mjs resolve their
// execFile/confluenceConfig via resolveCapabilityFetchExecFile /
// resolveCapabilityFetchConfluenceConfig (ensureCapabilityEvidence.mjs) --
// both are HARD-WIRED I/O edges with only an on/off env toggle
// (FQPO_ENABLE_CAPABILITY_FETCH), never a "what fake to use" seam. Enabling
// the flag there means a REAL spawnSync and a REAL read of
// ~/.confluence-cli/config.json -- exactly the live leg this whole plan keeps
// exclusively behind `npm run canary:capability-fetch`, which this suite must
// never touch (README: "no network, no credentials, no live agents"). There
// is structurally no way to drive a scripted execFile/fetchImpl/lookup
// through runPhase2_5. ensureCapabilityEvidence.mjs IS a real production
// entry point though (its own header: "the shared fresh/refine
// capability-evidence PREPARATION step") -- it is what runPhase2_5.mjs's
// prepareCapabilityEvidence calls, and it is the ONE function in this lane
// that accepts execFile/fetchImpl/lookup/confluenceConfig as injected data.
// Calling it directly, three times (matching the exact "fetch-prepared,
// resume, then draft-adopted" shape ensureCapabilityEvidence.test.mjs's own
// "resume" tests already use), is the only way to exercise the real
// runCapabilityFetch deterministically.
//
// The fixture SHAPES below are not idealized -- they mirror the plan's
// controller addendum's verified live-canary receipts almost exactly:
// confluence-search returns AMBIGUOUS (25 candidate page ids, never guessed
// among), one Tavily-discovered URL resolves to a corporate-internal address
// and is SSRF-rejected (CAPABILITY_FETCH_PRIVATE_ADDRESS, using the exact
// 10.13.65.105 the live canary observed), and the other
// (community.strategy.com) fetches cleanly and is what grounds the published
// article. A fixture that can only ever succeed is not the coverage this
// task exists to add.
//
// STEP 2/3 (plan 2026-07-18): the operator lane is now default-PERMISSIVE
// (no origin allowlist, no private-address SSRF refusal), and a Confluence
// multi-hit is `ambiguous` (a success path), not an `error`. This scenario
// deliberately opts into STRICT origin mode (FQPO_CAPABILITY_FETCH_ALLOW_ALL_ORIGINS=0,
// set in `env` below) so it keeps exercising the SSRF-refusal + mixed-outcome
// path it was built for — the permissive default is covered by
// capabilityFetchRunner/capabilityHttpFetch unit tests. The confluence-search
// receipt is now `ambiguous` (no summarizer is wired here, so a multi-hit
// degrades to an audit-only receipt carrying the 25 candidate ids, still no
// export) — the assertions below track that.
//
// The draft-resolver step (qa-capability-draft-resolver) is the ONE place
// this scenario still writes bytes directly rather than calling production
// code -- it is a zero-tool, response-only LLM agent by design (Item 5.3),
// so nothing in an offline suite can "really" run it. Every other scenario
// in this suite simulates its output the same way; this scenario is
// different only in that the manifest it cites is the REAL one
// runCapabilityFetch just wrote, not a pre-authored fixture.
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { ensureCapabilityEvidence } from '../../../scripts/lib/capability/ensureCapabilityEvidence.mjs'
import { resolveDecisionContext } from '../../../scripts/lib/featureRouting/decisionContext.mjs'
import { deriveCapabilitySlug } from '../../../scripts/lib/capability/capabilityFetchRunner.mjs'
import { readParityShard } from '../../../scripts/lib/capability/parityMapStore.mjs'
import { hashCapabilityReference, normalizeReference } from '../../../scripts/lib/featureRouting/featureTypeRouting.mjs'
import * as F from '../lib/fixtures.mjs'

export const id = 'capability-acquisition-path'
export const number = 21
export const description = 'the full research -> receipts -> draft -> validate -> publish -> shard write-back lane, driven end to end through the REAL runCapabilityFetch adapters via canned execFile/fetchImpl/lookup fixtures (never pre-seeding the manifest like scenarios 1-20) -- confluence ambiguous (25 candidates, no export), one SSRF-rejected HTTP url, one grounded HTTP url that publishes the article'

// Deliberately its own reference/slug -- never F.REFERENCE/F.SLUG (shared by
// other scenarios in this suite) -- so this scenario's fixtures are
// self-contained.
const REFERENCE = 'History List Subscription Delivery Frequency'
const SLUG = deriveCapabilitySlug(REFERENCE)
const STANZA_ID = 'delivery-frequency'
const VALUES = ['Daily', 'Weekly']
const GROUNDED_URL = 'https://community.strategy.com/article/history-list-delivery'
const PRIVATE_URL = 'https://www2.microstrategy.com/producthelp/webhistorylist'
// The exact corporate-internal address the plan's controller addendum
// verified a real split-horizon DNS resolving a public docs host to.
const PRIVATE_ADDRESS = '10.13.65.105'
const PUBLIC_ADDRESS = '203.0.113.50'

// Never resolved from the developer's real ~/.confluence-cli/config.json --
// an injected literal, exactly like capabilityFetchRunner.test.mjs's own
// TEST_CONFLUENCE_CONFIG.
const TEST_CONFLUENCE_CONFIG = {
  origin: 'env', baseUrl: 'https://example.atlassian.net', apiPath: '/wiki/rest/api',
  authType: 'basic', email: 'qa@example.com', token: 'test-token',
}

const sha256 = (text) => createHash('sha256').update(text, 'utf8').digest('hex')

const ARTIFACT_HTML = '<html><body><h1>History List Subscription Delivery</h1>'
  + '<p>Delivery frequency options include Daily and Weekly delivery for History List subscriptions.</p>'
  + '</body></html>'
const ASSERTION_SPAN = 'Delivery frequency options include Daily and Weekly delivery for History List subscriptions.'

const confluenceRow = (rowId, title) => ({ content: { id: rowId, title }, excerpt: '' })

// 25 distinct candidate rows -- mirrors the exact count the addendum's live
// canary observed for an ambiguous full-text match. Never guessed among (see
// capabilityFetchHelpers.mjs's classifyPageIdCandidates: >1 is ALWAYS
// ambiguous, never ranked).
const AMBIGUOUS_ROWS = Array.from({ length: 25 }, (_, i) => confluenceRow(String(300001 + i), `History List Subscriptions ${i}`))

function makeClock() {
  let n = 0
  return () => `2026-07-17T00:00:${String(n++).padStart(2, '0')}.000Z`
}

// Serves BOTH the Confluence REST search endpoint AND the grounded HTTP
// artifact fetch through the ONE injected fetchImpl -- exactly what
// production must do (searchPages and fetchAllowlistedArtifact never get
// separate seams). PRIVATE_URL never reaches this function at all --
// capabilityHttpFetch.mjs's SSRF guard resolves DNS and refuses BEFORE
// fetchImpl is ever called (see buildLookup below and the module header in
// capabilityHttpFetch.mjs).
function buildFetchImpl() {
  return async (url) => {
    const s = String(url)
    if (s.includes('/content/search')) {
      return {
        status: 200,
        ok: true,
        headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({ results: AMBIGUOUS_ROWS, _links: {} }),
      }
    }
    if (s.startsWith(GROUNDED_URL)) {
      return {
        status: 200,
        headers: new Headers({ 'content-type': 'text/html' }),
        body: new ReadableStream({
          start(controller) {
            controller.enqueue(new TextEncoder().encode(ARTIFACT_HTML))
            controller.close()
          },
        }),
      }
    }
    throw new Error(`buildFetchImpl: unexpected fetch: ${s}`)
  }
}

// DNS resolution is a SEPARATE seam from fetchImpl
// (capabilityHttpFetch.mjs's validateResolvedAddress) -- the SSRF guard runs
// it BEFORE ever calling fetchImpl, so THIS is what actually produces the
// CAPABILITY_FETCH_PRIVATE_ADDRESS rejection, never a fetchImpl branch.
function buildLookup() {
  return async (hostname) => (
    hostname === 'www2.microstrategy.com'
      ? [{ address: PRIVATE_ADDRESS, family: 4 }]
      : [{ address: PUBLIC_ADDRESS, family: 4 }]
  )
}

// The Tavily subprocess leg -- the ONLY execFile call this scenario ever
// reaches (confluence-search is ambiguous, so export never runs; the HTTP
// legs go through fetchImpl/lookup, not execFile).
function buildExecFile() {
  const tavilyMarkdown = [
    '## Sources', '',
    '- **Legacy KB**', `  ${GROUNDED_URL}`, '',
    '- **Internal mirror**', `  ${PRIVATE_URL}`, '',
  ].join('\n')
  return (command) => {
    if (command === 'node') return { status: 0, stdout: tavilyMarkdown, stderr: '' }
    throw new Error(`buildExecFile: unexpected command: ${command}`)
  }
}

// The tool-less draft-resolver's simulated output, citing the REAL receipt
// (`sourceToken`) the real runCapabilityFetch call produced -- never a
// fixture placeholder id. Mirrors lib/fixtures.mjs's buildDraftText shape.
function buildDraftText(sourceToken) {
  return [
    '---',
    'title: Capability Matrix -- History List Subscription Delivery Frequency',
    'type: domain',
    'tags: [capability-matrix, history-list]',
    `source: legacy-capability-research/${SLUG}`,
    'status: reviewed',
    '---',
    '',
    'Draft authored by the resolver from the fetch excerpts above.',
    '',
    '## Capability matrix',
    '',
    '```',
    [`id: ${STANZA_ID}`, `values: ${VALUES.join(' | ')}`, 'axes: -', `source: ${sourceToken}`].join('\n'),
    '```',
    '',
    '## Unconfirmed',
    '',
    '',
    '## Evidence bindings',
    '',
    '| stanza_id | value | receipt_token | assertion_span |',
    '| --- | --- | --- | --- |',
    ...VALUES.map((v) => `| ${STANZA_ID} | ${v} | ${sourceToken} | ${ASSERTION_SPAN} |`),
    '',
  ].join('\n')
}

export async function run() {
  const failures = []
  const check = (cond, msg) => { if (!cond) failures.push(msg) }

  const mapDir = F.freshMapDir()
  const knowledgeDir = F.freshKnowledgeDir()
  const base = F.freshRunBase()
  const featureId = 'BCIN-S21'
  const runDir = join(base, featureId)

  try {
    // The decisionContext comes from the REAL production resolver, never a
    // hand-built literal (round 2, Minor 2 — mirrors scenario 18's own
    // `resolveDecisionContext({ featureId, task: {}, env })` precedent). A
    // literal would let this scenario pin a state production never produces
    // (e.g. `mapEntry: null` alongside a shard that exists on disk) and would
    // notice nothing if resolveDecisionContext's own contract drifted. This
    // way the operator declaration is persisted by the real writer and
    // mapEntry is populated by the real readParityShard, exactly as a live
    // run would arrive at this lane.
    const env = F.buildEnv(mapDir, {
      KNOWLEDGE_DIR: knowledgeDir,
      FQPO_FEATURE_TYPE: `feature_type=parity-port legacy_reference=${REFERENCE} capability_applicability=required`,
      // STRICT origin mode: preserves this scenario's SSRF-refusal coverage
      // under Step 2's default-permissive flip (see the header note).
      FQPO_CAPABILITY_FETCH_ALLOW_ALL_ORIGINS: '0',
    })
    const decisionContext = await resolveDecisionContext({ featureId, task: {}, env })
    check(decisionContext.ok, `expected a decided context, got halt: ${decisionContext.haltText}`)
    check(decisionContext.decision?.capability_applicability === 'required', `expected applicability=required, got ${decisionContext.decision?.capability_applicability}`)
    check(decisionContext.mapEntry?.legacy_reference === REFERENCE, `expected the real resolver to populate mapEntry from the persisted shard, got ${JSON.stringify(decisionContext.mapEntry)}`)
    check(
      Array.isArray(decisionContext.capabilityMatrixPaths) && decisionContext.capabilityMatrixPaths.length === 0,
      `no local article should resolve yet — that is what sends this run down the research lane, got ${JSON.stringify(decisionContext.capabilityMatrixPaths)}`,
    )

    let execFileCalls = 0
    let fetchCalls = 0
    const rawExecFile = buildExecFile()
    const rawFetchImpl = buildFetchImpl()
    const execFile = (...args) => { execFileCalls += 1; return rawExecFile(...args) }
    const fetchImpl = (...args) => { fetchCalls += 1; return rawFetchImpl(...args) }
    const lookup = buildLookup()
    const callEnsure = () => ensureCapabilityEvidence({
      decisionContext, runDir, featureId, env, mode: 'fresh',
      execFile, fetchImpl, lookup, now: makeClock(), confluenceConfig: TEST_CONFLUENCE_CONFIG,
    })

    // ---- leg 1: research + receipts (the REAL runCapabilityFetch) --------
    const first = await callEnsure()
    check(first.stage === 'fetch-prepared', `expected fetch-prepared, got ${first.stage} (article=${JSON.stringify(first.article)})`)
    check(execFileCalls === 1, `expected exactly one Tavily execFile call, got ${execFileCalls}`)
    check(fetchCalls === 2, `expected exactly two fetchImpl calls (confluence search + 1 grounded http fetch), got ${fetchCalls}`)

    const manifestPath = F.manifestPathFor(runDir, featureId)
    check(existsSync(manifestPath), 'expected a REAL fetch manifest to be written by runCapabilityFetch (never pre-seeded)')
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
    check(manifest.attempts.length === 4, `expected 4 attempts (search, tavily, 2x http-fetch), got ${manifest.attempts.length}: ${JSON.stringify(manifest.attempts.map((a) => a.tool))}`)

    const searchAttempt = manifest.attempts.find((a) => a.tool === 'confluence-search')
    check(searchAttempt?.status === 'ambiguous', `expected confluence-search to be an ambiguous (audit, non-error) attempt, got ${JSON.stringify(searchAttempt)}`)
    check(searchAttempt?.reason === 'ambiguous', `expected reason=ambiguous, got ${searchAttempt?.reason}`)
    check(searchAttempt?.http_status === null, `an ambiguous selection refusal carries no http_status, got ${searchAttempt?.http_status}`)
    check(Array.isArray(searchAttempt?.candidate_page_ids) && searchAttempt.candidate_page_ids.length === 25, `expected 25 candidate_page_ids, got ${searchAttempt?.candidate_page_ids?.length}`)
    check(!manifest.attempts.some((a) => a.tool === 'confluence-export'), 'export must never be attempted after an ambiguous search')

    const tavilyAttempt = manifest.attempts.find((a) => a.tool === 'tavily')
    check(tavilyAttempt?.status === 'ok', `expected tavily ok, got ${JSON.stringify(tavilyAttempt)}`)
    check(
      JSON.stringify([...(tavilyAttempt?.result_urls || [])].sort()) === JSON.stringify([GROUNDED_URL, PRIVATE_URL].sort()),
      `unexpected tavily result_urls: ${JSON.stringify(tavilyAttempt?.result_urls)}`,
    )

    const httpAttempts = manifest.attempts.filter((a) => a.tool === 'http-fetch')
    check(httpAttempts.length === 2, `expected 2 http-fetch attempts, got ${httpAttempts.length}`)

    const rejected = httpAttempts.find((a) => a.query_or_url === PRIVATE_URL)
    check(rejected?.status === 'error', `expected the internal-resolving URL to be rejected, got ${JSON.stringify(rejected)}`)
    check(rejected?.reason === 'CAPABILITY_FETCH_PRIVATE_ADDRESS', `expected the SSRF guard's real refusal code, got ${rejected?.reason}`)
    check(rejected?.artifact === null, 'a rejected fetch must leave no artifact')
    check(rejected?.artifact_sha256 === null, 'a rejected fetch must record no artifact hash')

    const grounded = httpAttempts.find((a) => a.query_or_url === GROUNDED_URL)
    check(grounded?.status === 'ok', `expected the public URL to fetch cleanly, got ${JSON.stringify(grounded)}`)
    check(grounded?.reason === null, 'a successful fetch carries no failure reason')
    if (grounded?.artifact) {
      const artifactAbs = join(F.fetchRootFor(runDir, featureId), grounded.artifact)
      check(existsSync(artifactAbs), 'expected the grounded artifact to actually be written to disk')
      const artifactBytes = readFileSync(artifactAbs, 'utf8')
      check(artifactBytes === ARTIFACT_HTML, 'artifact bytes must be exactly what fetchImpl served')
      check(grounded.artifact_sha256 === sha256(ARTIFACT_HTML), 'artifact_sha256 must match the hashed artifact bytes')
    } else {
      failures.push('grounded http-fetch attempt has no artifact -- cannot verify bytes')
    }

    // ---- leg 1b: a resume before the draft exists never re-fetches -------
    const resumeBeforeDraft = await callEnsure()
    check(resumeBeforeDraft.stage === 'fetch-prepared', `expected fetch-prepared again on manifest reuse, got ${resumeBeforeDraft.stage}`)
    check(execFileCalls === 1 && fetchCalls === 2, `manifest reuse must never re-invoke the fetch adapters, got execFileCalls=${execFileCalls} fetchCalls=${fetchCalls}`)

    // ---- leg 2: simulate the tool-less draft-resolver's OWN output -------
    const sourceToken = grounded ? `receipt:${grounded.attempt_id}#${grounded.artifact_id}` : 'receipt:missing#missing'
    writeFileSync(F.draftPathFor(runDir, featureId), buildDraftText(sourceToken))

    // ---- leg 3: validate + publish + shard write-back (the REAL chain) ---
    const second = await callEnsure()
    check(execFileCalls === 1 && fetchCalls === 2, `adopting the draft must never re-invoke the fetch adapters, got execFileCalls=${execFileCalls} fetchCalls=${fetchCalls}`)
    check(second.stage === 'draft-adopted', `expected draft-adopted, got ${second.stage}; article diagnostics: ${JSON.stringify(second.article?.diagnostics)}`)
    check(second.pendingReview?.slug === SLUG, `expected pendingReview slug ${SLUG}, got ${JSON.stringify(second.pendingReview)}`)

    const articlePath = join(knowledgeDir, 'domain', `${SLUG}.md`)
    check(existsSync(articlePath), 'expected the article to actually be published to the knowledge dir')
    const publishedText = readFileSync(articlePath, 'utf8')
    check(publishedText.includes('status: draft'), 'a machine-authored draft must be force-downgraded to status: draft on publish')
    check(publishedText.includes(sourceToken), 'the published article must retain the real receipt token, not a fixture placeholder')

    const shard = await readParityShard(mapDir, featureId)
    check(shard?.capability_matrix === SLUG, `expected shard capability_matrix=${SLUG}, got ${JSON.stringify(shard?.capability_matrix)}`)
    check(
      shard?.capability_reference_hash === hashCapabilityReference(normalizeReference(REFERENCE)),
      'expected the shard reference hash to bind the correct legacy_reference',
    )
  } catch (error) {
    failures.push(`unexpected throw: ${error.stack || error.message}`)
  }

  return { id, number, description, pass: failures.length === 0, failures }
}
