// Task 7 Step 2 — failing-first tests for feedbackRecorder.mjs (plan-constraints
// "Fixture observability and knowledge provenance"): the sanitized, allowlisted
// knowledge_feedback_results.json sidecar built ONLY from real run results; the
// verified/unverified/unsupported ladder (success verifies the exact recorded scope
// only; one failure stays unverified; unsupported needs two reproducible clean-session
// failures with the same diagnosed limitation); fail-closed rejection of credentials,
// authenticated URLs, absolute result_refs, raw HTTP bodies, screenshots, unrestricted
// error text, and secret-scan failures; and the inventory gate — only a successful
// capability-bearing object ever reaches inventorySyncHook.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  FEEDBACK_ALLOWED_FIELDS, FEEDBACK_STATUSES,
  sanitizeFeedbackRecord, deriveProbeOutcome, buildFeedbackResults, writeFeedbackResults,
  inventoryCandidateForProbe, FEEDBACK_RESULTS_FILENAME,
} from '../../lib/coverage-contract/feedbackRecorder.mjs'
import { maybeRecordToInventory } from '../../lib/object-provisioning/inventorySyncHook.mjs'
import { readInventory } from '../../../../strategy-object-inventory/scripts/lib/inventoryRepository.mjs'
import { emptyInventory } from '../../../../strategy-object-inventory/scripts/lib/inventoryStore.mjs'

const PROBE = {
  probe_id: 'probe_00000001', display_id: 'FB-1', fixture: 'RPT_ColMetricAllDataTypes',
  capability: 'author-fixture', evidence_required: ['surface', 'route', 'result_status', 'relative_result_ref'],
  targets: ['strategy-object-inventory'],
}

const successAttempt = (over = {}) => ({
  outcome: 'success', clean_session: true, diagnosis: null,
  surface: 'Library-Report', route: 'browser', environment_alias: 'env-a', build: '11.6.0700.01234',
  observed_at: '2026-07-23T10:00:00Z', result_ref: 'scenarios/unit-1/result.json',
  object_name: 'RPT_ColMetricAllDataTypes', ...over,
})

const failureAttempt = (over = {}) => ({
  outcome: 'failure', clean_session: true, diagnosis: 'metric editor rejects BigDecimal on this surface',
  surface: 'Library-Report', route: 'browser', environment_alias: 'env-a', build: '11.6.0700.01234',
  observed_at: '2026-07-23T11:00:00Z', result_ref: 'scenarios/unit-1/result.json', ...over,
})

const validRecord = (over = {}) => ({
  probe_id: 'probe_00000001', status: 'verified', observed_at: '2026-07-23T10:00:00Z',
  surface: 'Library-Report', route: 'browser', environment_alias: 'env-a',
  build: '11.6.0700.01234', result_ref: 'scenarios/unit-1/result.json', inventory_recorded: true,
  ...over,
})

// ── verified / unverified / unsupported ladder ───────────────────────────────

describe('deriveProbeOutcome ladder', () => {
  it('one successful creation verifies ONLY the exact recorded surface/route/environment/build scope', () => {
    const outcome = deriveProbeOutcome([successAttempt()])
    expect(outcome.status).toBe('verified')
    expect(outcome.scope).toEqual({
      surface: 'Library-Report', route: 'browser', environment_alias: 'env-a', build: '11.6.0700.01234',
    })
  })

  it('a single failure remains unverified — never unsupported', () => {
    expect(deriveProbeOutcome([failureAttempt()]).status).toBe('unverified')
  })

  it('two clean-session failures with the SAME diagnosed limitation become unsupported', () => {
    const outcome = deriveProbeOutcome([failureAttempt(), failureAttempt({ observed_at: '2026-07-23T12:00:00Z' })])
    expect(outcome.status).toBe('unsupported')
    expect(outcome.diagnosis).toBe('metric editor rejects BigDecimal on this surface')
  })

  it('two failures with different diagnoses stay unverified', () => {
    const outcome = deriveProbeOutcome([failureAttempt(), failureAttempt({ diagnosis: 'a different failure mode' })])
    expect(outcome.status).toBe('unverified')
  })

  it('a dirty-session repeat failure does not count toward unsupported', () => {
    const outcome = deriveProbeOutcome([failureAttempt(), failureAttempt({ clean_session: false })])
    expect(outcome.status).toBe('unverified')
  })

  // Minor 1 (Task 7 Fix Round 1): the plan constraint reads "unsupported requires
  // authoritative evidence OR two reproducible clean-session failures" — only the
  // two-clean-failures branch existed. A SINGLE failure carrying a clean
  // (relative, non-traversing, non-URL, non-screenshot, redaction/secret-scan-clean)
  // authoritative_evidence_ref is now enough on its own.
  it('a single failure carrying a clean authoritative_evidence_ref becomes unsupported without a second failure', () => {
    const outcome = deriveProbeOutcome([
      failureAttempt({ authoritative_evidence_ref: 'scenarios/unit-1/product-limitation-evidence.json' }),
    ])
    expect(outcome.status).toBe('unsupported')
    expect(outcome.diagnosis).toBe('metric editor rejects BigDecimal on this surface')
  })

  it('an authoritative_evidence_ref that is absolute, traversing, a URL, or a screenshot is never trusted — falls back to the unverified/two-clean-failure ladder', () => {
    const dirtyRefs = [
      '/etc/passwd',
      '../../outside-run-dir/evidence.json',
      'https://example.com/evidence.json',
      'scenarios/unit-1/screenshots/evidence.png',
    ]
    for (const ref of dirtyRefs) {
      const outcome = deriveProbeOutcome([failureAttempt({ authoritative_evidence_ref: ref })])
      expect(outcome.status).toBe('unverified')
    }
  })

  it('an authoritative_evidence_ref carrying a secret/credential is never trusted', () => {
    const outcome = deriveProbeOutcome([
      failureAttempt({ authoritative_evidence_ref: 'Bearer abc.def' }),
    ])
    expect(outcome.status).toBe('unverified')
  })

  it('without an authoritative_evidence_ref, existing behavior is unchanged: a single failure stays unverified', () => {
    expect(deriveProbeOutcome([failureAttempt({ authoritative_evidence_ref: undefined })]).status).toBe('unverified')
  })
})

// ── allowlist + redaction sanitization (fail-closed) ─────────────────────────

describe('sanitizeFeedbackRecord', () => {
  it('accepts a fully-valid record and keeps ONLY allowlisted fields', () => {
    const { ok, record, failures } = sanitizeFeedbackRecord(validRecord())
    expect(failures).toEqual([])
    expect(ok).toBe(true)
    expect(Object.keys(record).sort()).toEqual([...FEEDBACK_ALLOWED_FIELDS].sort())
    expect(FEEDBACK_STATUSES).toEqual(['verified', 'unverified', 'unsupported'])
  })

  it('rejects records carrying non-allowlisted fields: raw HTTP bodies, screenshots, unrestricted errors', () => {
    for (const extra of [
      { http_body: '<html>500 Internal Server Error</html>' },
      { screenshot: 'data:image/png;base64,AAAA' },
      { error: 'TypeError: cannot read properties at https://env/internal' },
    ]) {
      const { ok, failures } = sanitizeFeedbackRecord(validRecord(extra))
      expect(ok).toBe(false)
      expect(failures.join(' ')).toContain(Object.keys(extra)[0])
    }
  })

  it('rejects absolute, traversing, and URL result_refs — only relative refs are allowed', () => {
    for (const result_ref of ['/abs/result.json', '../../etc/passwd', 'https://env/api/result.json?authToken=x']) {
      const { ok } = sanitizeFeedbackRecord(validRecord({ result_ref }))
      expect(ok).toBe(false)
    }
  })

  it('rejects screenshot artifacts as result_ref', () => {
    expect(sanitizeFeedbackRecord(validRecord({ result_ref: 'screenshots/unit-1.png' })).ok).toBe(false)
  })

  it('rejects credentials and authenticated URLs in any field', () => {
    expect(sanitizeFeedbackRecord(validRecord({ build: 'build password=hunter2' })).ok).toBe(false)
    expect(sanitizeFeedbackRecord(validRecord({ surface: 'Library?authToken=abc123' })).ok).toBe(false)
  })

  it('rejects records that fail the secret scan (Bearer tokens, JWT-shaped strings)', () => {
    expect(sanitizeFeedbackRecord(validRecord({ environment_alias: 'Bearer abc.def' })).ok).toBe(false)
    expect(sanitizeFeedbackRecord(validRecord({ build: 'eyJhbGciOiJIUzI1NiJ9' })).ok).toBe(false)
  })

  it('rejects schema violations: bad status, malformed probe_id, non-boolean inventory_recorded', () => {
    expect(sanitizeFeedbackRecord(validRecord({ status: 'confirmed' })).ok).toBe(false)
    expect(sanitizeFeedbackRecord(validRecord({ probe_id: 'probe-1' })).ok).toBe(false)
    expect(sanitizeFeedbackRecord(validRecord({ inventory_recorded: 'yes' })).ok).toBe(false)
  })
})

// ── building + persisting results ────────────────────────────────────────────

describe('buildFeedbackResults', () => {
  const contract = { knowledge_feedback: [PROBE, { ...PROBE, probe_id: 'probe_00000002', display_id: 'FB-2', fixture: 'RPT_Other' }] }

  it('does not claim inventory persistence before an inventory writer actually records the candidate', () => {
    const { records, rejections } = buildFeedbackResults({
      contract, attemptsByProbe: { probe_00000001: [successAttempt()] },
    })
    expect(rejections).toEqual([])
    expect(records).toHaveLength(1)
    expect(records[0]).toMatchObject({ probe_id: 'probe_00000001', status: 'verified', inventory_recorded: false })
    expect(Object.keys(records[0]).sort()).toEqual([...FEEDBACK_ALLOWED_FIELDS].sort())
  })

  it('a record that fails sanitization is rejected visibly, not silently dropped or persisted', () => {
    const { records, rejections } = buildFeedbackResults({
      contract,
      attemptsByProbe: { probe_00000001: [successAttempt({ result_ref: '/absolute/result.json' })] },
    })
    expect(records).toEqual([])
    expect(rejections).toHaveLength(1)
    expect(rejections[0].probe_id).toBe('probe_00000001')
    expect(rejections[0].failures.length).toBeGreaterThan(0)
  })

  it('a failed probe records unverified with inventory_recorded false', () => {
    const { records } = buildFeedbackResults({
      contract, attemptsByProbe: { probe_00000001: [failureAttempt()] },
    })
    expect(records[0]).toMatchObject({ status: 'unverified', inventory_recorded: false })
  })
})

describe('writeFeedbackResults', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'fbr-')) })
  afterEach(() => rmSync(runDir, { recursive: true, force: true }))

  it('persists sanitized records atomically to knowledge_feedback_results.json with visible rejections', async () => {
    const built = buildFeedbackResults({
      contract: { knowledge_feedback: [PROBE] },
      attemptsByProbe: { probe_00000001: [successAttempt()] },
    })
    const { path } = await writeFeedbackResults(runDir, built)
    expect(path).toBe(join(runDir, FEEDBACK_RESULTS_FILENAME))
    const persisted = JSON.parse(readFileSync(path, 'utf8'))
    expect(persisted.records).toHaveLength(1)
    expect(persisted.records[0].probe_id).toBe('probe_00000001')
    expect(persisted.rejected).toEqual([])
  })

  it('never persists a rejected record', async () => {
    const built = buildFeedbackResults({
      contract: { knowledge_feedback: [PROBE] },
      attemptsByProbe: { probe_00000001: [successAttempt({ build: 'password=oops' })] },
    })
    const { path } = await writeFeedbackResults(runDir, built)
    const persisted = JSON.parse(readFileSync(path, 'utf8'))
    expect(persisted.records).toEqual([])
    expect(persisted.rejected).toHaveLength(1)
    expect(JSON.stringify(persisted)).not.toContain('oops')
  })
})

// ── inventory gate: only successful capability-bearing objects flow through ──

describe('inventory gating', () => {
  it('a successful creation yields a created-shaped candidate carrying observed capabilities', () => {
    const candidate = inventoryCandidateForProbe({ probe: PROBE, attempts: [successAttempt()] })
    expect(candidate).toMatchObject({
      status: 'created', object_name: 'RPT_ColMetricAllDataTypes', observed_capabilities: ['author-fixture'],
    })
  })

  it('failed and unsupported probes never produce an inventory candidate — no fake objects', () => {
    expect(inventoryCandidateForProbe({ probe: PROBE, attempts: [failureAttempt()] })).toBeNull()
    expect(inventoryCandidateForProbe({ probe: PROBE, attempts: [failureAttempt(), failureAttempt()] })).toBeNull()
  })

  it('maybeRecordToInventory records observed capabilities for a created object', async () => {
    const repoRoot = mkdtempSync(join(tmpdir(), 'fbr-inv-'))
    const runDir = join(repoRoot, 'run')
    mkdirSync(runDir, { recursive: true })
    writeFileSync(join(runDir, 'objects_to_create.json'), JSON.stringify({
      strategy_objects: [{ name: 'RPT_ColMetricAllDataTypes', object_type: 'report', target_location: '/Shared Reports/BCIN-9999/' }],
      standalone_files: [],
    }))
    try {
      const res = await maybeRecordToInventory({
        runDir, unitId: 'probe_00000001',
        result: { object_name: 'RPT_ColMetricAllDataTypes', status: 'created', location: 'G77', observed_capabilities: ['author-fixture'] },
        repoRoot, env: { QA_BI_DEFAULT_URL: 'https://tec-l-1183620.labs.microstrategy.com/MicroStrategy' },
      })
      expect(res.recorded).toBe(true)
      const inv = await readInventory(repoRoot, 'tec-l-1183620', emptyInventory({ id: 'tec-l-1183620' }))
      const obj = inv.objects.find((o) => o.name === 'RPT_ColMetricAllDataTypes')
      expect(obj.capabilities).toEqual(['author-fixture'])
    } finally {
      rmSync(repoRoot, { recursive: true, force: true })
    }
  })
})
