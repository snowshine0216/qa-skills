#!/usr/bin/env node
// eval:capability-acquisition (plan 2026-07-18, Step 5) — the BCIN-8194 EXIT GATE.
//
// Replays a REAL, persisted BCIN-8194 fetch generation (captured live once
// under the Step 2 default-permissive HTTP posture — the fetch that finally
// GROUNDED the history-list docs the old strict SSRF guard refused) fully
// OFFLINE: no network, no subprocess, no live agent. It proves the whole
// acquisition lane end to end against fixed bytes:
//
//   1. the persisted manifest's grounding artifact is picked up by
//      renderCapabilityDraftPrompt (included > 0), and its receipt token is in
//      the prompt;
//   2. a draft-resolver's output (faked here, exactly as every phase2_5-integration
//      scenario simulates the tool-less resolver) that cites that real receipt +
//      a verbatim assertion span from the real artifact VALIDATES — i.e. the
//      article GROUNDS >= 1 spine value against the real fetched evidence.
//
// The fixture is a REAL capture (fixtures/BCIN-8194/), never hand-authored
// bytes; regenerate it by re-running the live fetch + curating the manifest to
// the grounded core (see the plan's Step 5.3).
import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { renderCapabilityDraftPrompt } from '../../scripts/lib/capability/ensureCapabilityEvidence.mjs'
import { validateCapabilityDraft } from '../../scripts/lib/capability/capabilityDraftPersist.mjs'
import { deriveCapabilitySlug } from '../../scripts/lib/capability/capabilityFetchRunner.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const FIXTURE = resolve(HERE, 'fixtures', 'BCIN-8194')
const MANIFEST_PATH = join(FIXTURE, 'capability_fetch_manifest_BCIN-8194.json')
const FETCH_ROOT = join(FIXTURE, 'capability_fetch_BCIN-8194')

const REFERENCE = 'MicroStrategy Web History List subscription'
const SLUG = deriveCapabilitySlug(REFERENCE)
const GROUNDED_RECEIPT = 'receipt:att-7#att-7' // the history_list_subscription.htm http-fetch
const STANZA_ID = 'history-list-subscription'
const VALUE = 'Create'
// Verbatim in the real att-7 bytes (the doc's own <title>/<h1>); carries the
// stanza tokens history/list/subscription for the "unrelated concept" guard.
const ASSERTION_SPAN = 'Create History List Subscriptions'

const DECISION = { feature_type: 'parity-port', legacy_reference: REFERENCE }

function buildDraftText() {
  return [
    '---',
    'title: Capability Matrix -- MicroStrategy Web History List subscription',
    'type: domain',
    'tags: [capability-matrix, history-list]',
    `source: legacy-capability-research/${SLUG}`,
    'status: reviewed', // force-downgraded to draft on publish; irrelevant to validation
    '---',
    '',
    'Draft authored by the resolver from the fetched history-list docs.',
    '',
    '## Capability matrix',
    '',
    '```',
    [`id: ${STANZA_ID}`, `values: ${VALUE}`, 'axes: -', `source: ${GROUNDED_RECEIPT}`].join('\n'),
    '```',
    '',
    '## Unconfirmed',
    '',
    '',
    '## Evidence bindings',
    '',
    '| stanza_id | value | receipt_token | assertion_span |',
    '| --- | --- | --- | --- |',
    `| ${STANZA_ID} | ${VALUE} | ${GROUNDED_RECEIPT} | ${ASSERTION_SPAN} |`,
    '',
  ].join('\n')
}

async function main() {
  const failures = []
  const check = (cond, msg) => { if (!cond) failures.push(msg) }

  const manifest = JSON.parse(readFileSync(MANIFEST_PATH, 'utf8'))

  // The fetch itself must have RESOLVED the multi-hit + grounded via HTTP.
  const search = manifest.attempts.find((a) => a.tool === 'confluence-search')
  check(search?.status === 'ambiguous', `confluence multi-hit must be ambiguous (a success path), got ${search?.status}`)
  const groundedHttp = manifest.attempts.find((a) => a.tool === 'http-fetch' && a.status === 'ok' && a.artifact)
  check(Boolean(groundedHttp), 'the fixture must carry at least one grounded (ok, artifact) http-fetch attempt')

  // 1. renderCapabilityDraftPrompt picks up the grounded artifact.
  const rendered = await renderCapabilityDraftPrompt({ manifest, fetchRoot: FETCH_ROOT, slug: SLUG, decision: DECISION })
  check(rendered.ok === true, `renderCapabilityDraftPrompt must return ok from persisted grounded evidence, got ${JSON.stringify(rendered)}`)
  check(typeof rendered.prompt === 'string' && rendered.prompt.includes(GROUNDED_RECEIPT), `the prompt must inline the grounded receipt ${GROUNDED_RECEIPT}`)

  // 2. A draft citing that real receipt + a verbatim span GROUNDS the value.
  const validation = await validateCapabilityDraft({ draftText: buildDraftText(), manifestPath: MANIFEST_PATH, fetchRoot: FETCH_ROOT })
  check(validation.ok === true, `the draft must validate against the real fetched evidence; errors: ${JSON.stringify(validation.errors)}`)
  check((validation.stanzas || []).some((s) => s.id === STANZA_ID && (s.values || []).includes(VALUE)),
    `the validated draft must ground the ${STANZA_ID}=${VALUE} spine value, got ${JSON.stringify(validation.stanzas)}`)

  const pass = failures.length === 0
  const label = pass ? 'PASS' : 'FAIL'
  console.log(`capability-acquisition (BCIN-8194)  ${label}  offline replay of the real grounded fetch -> grounded article`)
  for (const f of failures) console.log(`      - ${f}`)
  console.log('')
  console.log(pass ? 'ALL GATES PASSED' : 'GATE FAILURE')
  process.exitCode = pass ? 0 : 1
}

main().catch((error) => {
  console.error(`capability-acquisition eval threw: ${error.stack || error.message}`)
  process.exitCode = 1
})
