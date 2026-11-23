import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { display, slug } from '../../../../../lib/qa-review/index.mjs'
import { applyDecisions, decidePhase, jobStatesOf, rulesRecord } from '../../lib/runstate/decidePhase.mjs'
import { loadPack } from '../../lib/rules/pack.mjs'
import { SIGNALS, pack } from '../rules/fixtures.mjs'
import { RUN_ID, syntheticCases, syntheticProfile, syntheticRun, syntheticSnapshots } from '../render/fixtures/synthetic.mjs'
import { ruleDecided } from '../render/fixtures/ruleDecided.mjs'
import { loadRegistry } from '../../lib/rules/knownRegistry.mjs'
import { entry, registry } from '../rules/knownFixtures.mjs'

describe('jobStatesOf', () => {
  it('maps view jobs to their snapshot state (first view wins) and children to their build result', () => {
    const snapshots = [{ job: 'A', state: 'not-built' }, { job: 'B', state: 'failed' }, { job: 'A', state: 'passed' }]
    const childBuilds = [{ job: 'C', build: { result: 'UNSTABLE' } }, { job: 'B', build: { result: 'SUCCESS' } }, { job: 'D', build: {} }]
    expect(jobStatesOf(snapshots, childBuilds)).toEqual({ A: 'not-built', B: 'failed', C: 'unstable', D: 'failed' })
  })
})

describe('applyDecisions', () => {
  const [parent, tc] = syntheticCases()
  const asDecided = (kase, opts) => {
    const d = ruleDecided(kase, opts)
    return { caseId: kase.caseId, decision: d.decision, prose: d.prose }
  }

  it('sets decision and prose on the decided cases only, leaving the input untouched', () => {
    const out = applyDecisions([parent, tc], [asDecided(tc)])
    expect(out.errors).toEqual([])
    expect(out.cases[1].decision.decidedBy).toBe('rule:R-ENV-NETWORK')
    expect(out.cases[0].decision).toBeNull()
    expect(tc.decision).toBeNull()
  })

  it('drops a decision the contract rejects and reports it', () => {
    const out = applyDecisions([parent], [asDecided(parent, { cls: 'SCRIPT' })])
    expect(out.cases[0].decision).toBeNull()
    expect(out.errors[0]).toMatch(/rules: decision on .*Parent_MultiJob#job rejected: decision\.class: a job-level case must be NOT ASSESSED or ENV/)
  })
})

describe('decidePhase: history before decide (temp run dir, injected buildHistory)', () => {
  const [, tc1, tc2] = syntheticCases()
  const failProduct = { verdict: 'FAIL PRODUCT', when: '2026-11-17', class: 'PRODUCT', jira: 'BCIN-9', knownRef: null, caseId: null, runId: null, source: 'outcome' }
  const pass = { ...failProduct, verdict: 'PASS', jira: null, class: null }
  const entries = { [tc1.caseKey]: { calls: [], hand: [failProduct], owner: [], specChangedSince: null, productVersionSince: null },
    [tc2.caseKey]: { calls: [], hand: [pass], owner: [], specChangedSince: null, productVersionSince: null } }
  let dir
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'ar-decide-')) })
  afterEach(() => rmSync(dir, { recursive: true, force: true }))

  const ctxFor = (seen) => ({
    runDir: dir, dataRoot: dir, runId: RUN_ID, profile: syntheticProfile, io: {}, clock: () => new Date('2026-11-18T05:00:00Z'),
    rules: { ...loadPack(JSON.stringify(pack([])), { signalIds: SIGNALS }), path: 'rules/x.json' },
    buildHistory: async (input) => { seen.push(input); return { entries, runsRead: ['synth:2026-11-17'], warnings: ['history: w'] } },
  })

  it('calls buildHistory with the cases, decides R-HAND, attaches hand results and writes history.json', async () => {
    const seen = []
    const run = { ...syntheticRun(), state: 'extracted', history: [], errors: [] }
    const out = await decidePhase(ctxFor(seen), run, { snapshots: syntheticSnapshots(), cases: [tc1, tc2] })
    expect(seen[0]).toMatchObject({ dataRoot: dir, runId: RUN_ID, profile: syntheticProfile, cases: [tc1, tc2], windowDays: 7 })
    const one = out.cases.find((c) => c.caseId === tc1.caseId)
    expect(one.decision).toMatchObject({ class: 'KNOWN', knownRef: 'BCIN-9', decidedBy: 'rule:R-HAND' })
    const two = out.cases.find((c) => c.caseId === tc2.caseId)
    expect(two.decision).toBeNull()
    expect(two.hand).toMatchObject({ verdict: 'PASS', when: '2026-11-17' })
    const written = JSON.parse(readFileSync(join(dir, 'cases', `${slug(tc2.caseId)}.json`), 'utf8'))
    expect(written.hand.verdict).toBe('PASS')
    const history = JSON.parse(readFileSync(join(dir, 'history.json'), 'utf8'))
    expect(history).toMatchObject({ kind: 'History', runId: RUN_ID, runsRead: ['synth:2026-11-17'], warnings: ['history: w'] })
    expect(out.history).toMatchObject({ runsRead: 1, stats: { caseKeys: 2, withHand: 2 }, warnings: ['history: w'] })
  })

  it('without a registry nothing is KNOWN by registry and rules.json records an empty known block', async () => {
    const run = { ...syntheticRun(), state: 'extracted', history: [], errors: [] }
    const out = await decidePhase(ctxFor([]), run, { snapshots: syntheticSnapshots(), cases: [tc1, tc2] })
    expect(out.known).toEqual({ entries: 0, active: 0, proposed: 0, retired: 0, matched: [], expired: [] })
    expect(JSON.parse(readFileSync(join(dir, 'rules.json'), 'utf8')).known).toEqual(out.known)
  })

  it('the registry (ctx.registry) decides KNOWN before R-HAND; matched and expired entries go to rules.json', async () => {
    const entries = [
      entry({ id: 'K-0001', match: { caseKeys: [tc1.caseKey], signature: tc1.signature } }),
      entry({ id: 'K-0002', match: { caseKeys: [tc2.caseKey], signature: tc2.signature }, reviewBy: '2026-11-01', note: 'stale' }),
    ]
    const ctx = { ...ctxFor([]), registry: loadRegistry(JSON.stringify(registry(entries))) }
    const run = { ...syntheticRun(), state: 'extracted', history: [], errors: [] }
    const out = await decidePhase(ctx, run, { snapshots: syntheticSnapshots(), cases: [tc1, tc2] })
    expect(out.cases.find((c) => c.caseId === tc1.caseId).decision).toMatchObject({ class: 'KNOWN', knownRef: 'K-0001', decidedBy: 'rule:R-KNOWN' })
    expect(out.cases.find((c) => c.caseId === tc2.caseId).decision).toBeNull()
    expect(out.known).toMatchObject({ entries: 2, active: 2, matched: [{ id: 'K-0001', caseIds: [tc1.caseId] }], expired: [{ id: 'K-0002', note: 'stale', reviewBy: '2026-11-01' }] })
    const record = JSON.parse(readFileSync(join(dir, 'rules.json'), 'utf8'))
    expect(record.known).toEqual(out.known)
    expect(record.decided).toContainEqual({ caseId: tc1.caseId, rule: 'R-KNOWN', class: 'KNOWN' })
  })
})

describe('decidePhase: R-DUP after R-HAND and R-CARRY (SPEC-duplicates-and-login D1)', () => {
  const [, tc1, tc2] = syntheticCases()
  const RUN_A = 'synth:2026-11-13'
  const checked = {
    runId: RUN_A, caseId: `${RUN_A}:${tc1.caseKey}`, reviewDate: '2026-11-13', class: 'POSSIBLE PROD', knownRef: null, decidedBy: 'llm:x',
    signature: tc1.signature, build: 1, commit: null, libraryVersion: null, iServerVersion: null, specChangedSince: [],
    productVersionSince: { library: { from: null, to: null }, iServer: { from: null, to: null } },
    settlement: { by: 'hand', verdict: 'FAIL PRODUCT', when: '2026-11-13', ref: RUN_A, knownRef: null }, clearance: null, jira: 'BCIN-10526',
  }
  const entries = { [tc1.caseKey]: { calls: [checked], hand: [], owner: [], specChangedSince: [], productVersionSince: null },
    [tc2.caseKey]: { calls: [], hand: [], owner: [], specChangedSince: null, productVersionSince: null } }
  let dir
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'ar-decide-dup-')) })
  afterEach(() => rmSync(dir, { recursive: true, force: true }))

  it('decides the duplicate by rule:R-DUP (pack default window 7 days) and returns it in duplicates; [] for the rest', async () => {
    const ctx = {
      runDir: dir, dataRoot: dir, runId: RUN_ID, profile: syntheticProfile, io: {}, clock: () => new Date('2026-11-18T05:00:00Z'),
      rules: { ...loadPack(JSON.stringify(pack([])), { signalIds: SIGNALS }), path: 'rules/x.json' },
      buildHistory: async () => ({ entries, runsRead: [RUN_A], warnings: [] }),
    }
    const run = { ...syntheticRun(), state: 'extracted', history: [], errors: [] }
    const out = await decidePhase(ctx, run, { snapshots: syntheticSnapshots(), cases: [tc1, tc2] })
    expect(out.cases.find((c) => c.caseId === tc1.caseId).decision).toMatchObject({ class: 'KNOWN', knownRef: 'BCIN-10526', decidedBy: 'rule:R-DUP', handTo: null })
    expect(out.duplicates).toEqual([{ caseId: tc1.caseId, tcId: tc1.tcId, of: RUN_A, ofDate: '2026-11-13', decided: 'KNOWN', jira: 'BCIN-10526' }])
    expect(out.run.errors).toEqual([])
    const late = await decidePhase({ ...ctx, clock: () => new Date('2026-11-21T05:00:00Z') }, { ...run, reviewDate: '2026-11-21' }, { snapshots: syntheticSnapshots(), cases: [tc1, tc2] })
    expect(late.duplicates).toEqual([])
  })
})

describe('decidePhase: a rule POSSIBLE PROD decision is contract-valid (the STR its prose must carry)', () => {
  const [, tc1] = syntheticCases()
  const failProduct = { verdict: 'FAIL PRODUCT', when: '2026-11-17', class: 'PRODUCT', jira: null, knownRef: null, caseId: null, runId: null, source: 'outcome' }
  const RUN_A = 'synth:2026-11-13'
  const checked = {
    runId: RUN_A, caseId: `${RUN_A}:${tc1.caseKey}`, reviewDate: '2026-11-13', class: 'POSSIBLE PROD', knownRef: null, decidedBy: 'llm:x',
    signature: tc1.signature, build: 1, commit: null, libraryVersion: null, iServerVersion: null, specChangedSince: [],
    productVersionSince: { library: { from: null, to: null }, iServer: { from: null, to: null } },
    settlement: { by: 'hand', verdict: 'FAIL PRODUCT', when: '2026-11-13', ref: RUN_A, knownRef: null }, clearance: null, jira: null,
  }
  let dir
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'ar-decide-str-')) })
  afterEach(() => rmSync(dir, { recursive: true, force: true }))
  const decideWith = (entry) => decidePhase({
    runDir: dir, dataRoot: dir, runId: RUN_ID, profile: syntheticProfile, io: {}, clock: () => new Date('2026-11-18T05:00:00Z'),
    rules: { ...loadPack(JSON.stringify(pack([])), { signalIds: SIGNALS }), path: 'rules/x.json' },
    buildHistory: async () => ({ entries: { [tc1.caseKey]: entry }, runsRead: [], warnings: [] }),
  }, { ...syntheticRun(), state: 'extracted', history: [], errors: [] }, { snapshots: syntheticSnapshots(), cases: [tc1] })

  it.each([
    ['R-HAND', { calls: [], hand: [failProduct], owner: [], specChangedSince: null, productVersionSince: null }],
    ['R-DUP', { calls: [checked], hand: [], owner: [], specChangedSince: [], productVersionSince: null }],
  ])('%s POSSIBLE PROD: Open <open URL> as {{login}} first, then an Expect step; nothing rejected', async (rule, entry) => {
    const out = await decideWith(entry)
    expect(out.run.errors).toEqual([])
    const kase = out.cases[0]
    expect(kase.decision).toMatchObject({ class: 'POSSIBLE PROD', decidedBy: `rule:${rule}`, handTo: null })
    expect(kase.prose.steps[0]).toBe(`Open ${display(tc1.openUrl)} as {{login}}`)
    expect(kase.prose.steps.at(-1)).toMatch(/^\d+\. Expect /)
  })
})

describe('rulesRecord', () => {
  it('records the pack, decided rule per case and the pending entries', () => {
    const d = ruleDecided(syntheticCases()[1])
    const record = rulesRecord({ path: 'rules/wdio-jenkins.json', sha: '0a1b2c3d' },
      { decided: [{ caseId: d.caseId, decision: d.decision }], pending: [{ caseId: 'x', prior: 'SCRIPT', rulesFired: ['R-FLAKY'] }], errors: [] })
    expect(record).toEqual({
      apiVersion: 'automation-review/v1', kind: 'RulesResult', pack: { path: 'rules/wdio-jenkins.json', sha: '0a1b2c3d' },
      decided: [{ caseId: d.caseId, rule: 'R-ENV-NETWORK', class: 'ENV' }],
      pending: [{ caseId: 'x', prior: 'SCRIPT', rulesFired: ['R-FLAKY'] }], errors: [], known: null,
    })
  })
})
