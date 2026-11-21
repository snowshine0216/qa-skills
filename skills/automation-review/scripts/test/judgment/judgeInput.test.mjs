import { describe, it, expect } from 'vitest'
import { hasSecret, resolved, sha8 } from '../../../../../lib/qa-review/index.mjs'
import { judgeContext } from '../../lib/adapters/wdio-jenkins/judgeContext.mjs'
import { clusterCases, judgeGroupKey } from '../../lib/judgment/cluster.mjs'
import { ALLOWED_CLASSES, CONTEXT_CAP_BYTES, buildJudgeInput, imagesMissingOf, judgeVersions } from '../../lib/judgment/judgeInput.mjs'
import { makeCase } from '../render/fixtures/synthetic.mjs'
import { shotCase } from '../render/fixtures/shots.mjs'

const AGENT = '---\nname: automation-review-judge\ndescription: d\nmodel: sonnet\ntools:\n  - Read\n  - Write\n---\n\nClassify.\n'
const VERSIONS = judgeVersions({ packSha: '41d2ddc5', agentText: AGENT })
const SPEC_FILE = 'evidence/_spec/0123abcd/tests/wdio/specs/a.spec.js'
const bytes = (s) => Buffer.byteLength(s, 'utf8')
const contextBytes = (input) => input.context.reduce((n, s) => n + bytes(s.title) + bytes(s.body), 0)

const withPassword = (kase, password) => ({ ...kase, account: { ...kase.account, password: resolved(password, 'constant:report.user.password', { secret: true }) } })
const withSpec = (kase, to = 40) => ({ ...kase, specRefs: { itBlock: { path: 'tests/wdio/specs/a.spec.js', file: SPEC_FILE, from: 1, to }, helpers: [] } })

const input = (cases, extra = {}) => {
  const [cluster] = clusterCases(cases)
  return buildJudgeInput({ runId: 'synth:2026-11-18', cluster, versions: VERSIONS, history: {}, priors: [], sources: {}, existing: new Set(), contextOf: judgeContext, ...extra })
}

describe('judgeVersions', () => {
  it('pack = the rule pack sha, judge = sha8 of the agent file text, model = its frontmatter model', () => {
    expect(VERSIONS).toEqual({ pack: '41d2ddc5', judge: sha8(AGENT), model: 'sonnet' })
  })
})

describe('buildJudgeInput', () => {
  const cases = ['TC1001_02', 'TC1001_01'].map((tcId) => makeCase({ job: 'Cluster_WDIO', n: 12, tcId, title: tcId, signature: 'aaaa1111' }))

  it('is a frozen JudgeInput for one cluster with public cases and no KNOWN in allowedClasses', () => {
    const out = input(cases)
    expect(out).toMatchObject({ apiVersion: 'qa-review/v1', kind: 'JudgeInput', runId: 'synth:2026-11-18', cluster: judgeGroupKey(cases[0]), versions: VERSIONS })
    expect(out.cases.map((c) => c.tcId)).toEqual(['TC1001_01', 'TC1001_02'])
    expect(out.cases[0].account.password).toEqual({ redacted: true })
    expect(out.allowedClasses).toEqual(['POSSIBLE PROD', 'SCRIPT', 'IMAGE', 'ENV', 'NOT ASSESSED'])
    expect(ALLOWED_CLASSES).not.toContain('KNOWN')
    expect(Object.isFrozen(out)).toBe(true)
  })

  it('carries the rules priors and the history of the cluster cases only', () => {
    const [a, b] = [...cases].sort((x, y) => (x.tcId < y.tcId ? -1 : 1))
    const priors = [{ caseId: a.caseId, prior: 'SCRIPT', rulesFired: ['R-SEL-INVALID'] }, { caseId: 'other', prior: null, rulesFired: [] }]
    const call = { runId: 'synth:2026-11-17', caseId: `synth:2026-11-17:${a.caseKey}`, reviewDate: '2026-11-17', class: 'SCRIPT', knownRef: null, signature: 'aaaa1111', specChangedSince: [], settlement: { by: 'hand', verdict: 'script', when: '2026-11-17', ref: 'synth:2026-11-17' } }
    const hand = { verdict: 'script', when: '2026-11-17', class: 'SCRIPT', jira: null, knownRef: null, caseId: call.caseId, runId: call.runId, source: 'hand-file' }
    const history = { [a.caseKey]: { calls: [call], hand: [hand], owner: [] }, 'wdio-jenkins:Other:TC9': { calls: [call], hand: [], owner: [] } }
    const out = input(cases, { priors, history })
    expect(out.priors).toEqual({ [a.caseId]: { prior: 'SCRIPT', rulesFired: ['R-SEL-INVALID'] } })
    expect(Object.keys(out.history)).toEqual([a.caseKey])
    expect(out.history[a.caseKey]).toEqual([{ runId: 'synth:2026-11-17', reviewDate: '2026-11-17', class: 'SCRIPT', knownRef: null, signature: 'aaaa1111',
      hand: { verdict: 'script', when: '2026-11-17', class: 'SCRIPT', jira: null }, settlement: call.settlement, clearance: null, specChangedSince: [] }])
    expect(out.priors[b.caseId]).toBeUndefined()
  })

  it('prefixes each context section with its TC id and replaces a repeated section by a pointer', () => {
    const contextOf = (k) => [{ title: 'Helper X', body: 'same helper body' }, { title: 'Attempts', body: `run_1 of ${k.tcId}` }]
    const out = input(cases, { contextOf })
    expect(out.context).toEqual([
      { title: 'TC1001_01 · Helper X', body: 'same helper body' },
      { title: 'TC1001_01 · Attempts', body: 'run_1 of TC1001_01' },
      { title: 'TC1001_02 · Helper X', body: '(same as TC1001_01)' },
      { title: 'TC1001_02 · Attempts', body: 'run_1 of TC1001_02' },
    ])
  })

  it('caps the context at 60 KB of text, sharing the budget between the cluster cases', () => {
    const huge = Array.from({ length: 4000 }, (_, i) => `const line${i} = 'ä value ${i}'`).join('\n')
    const big = Array.from({ length: 12 }, (_, i) => withSpec(makeCase({ job: 'Cluster_WDIO', n: 12, tcId: `TC1001_${String(i + 1).padStart(2, '0')}`, signature: 'aaaa1111', excerpt: 'x'.repeat(4000) }), 4000))
    const contextOf = (k) => [{ title: 'Console excerpt', body: k.excerpt }, { title: 'it block', body: `${k.tcId}\n${huge}` }, { title: 'Resolved fields', body: 'r' }]
    const out = input(big, { contextOf })
    expect(CONTEXT_CAP_BYTES).toBe(60 * 1024)
    expect(contextBytes(out)).toBeLessThanOrEqual(CONTEXT_CAP_BYTES)
    expect(new Set(out.context.map((s) => s.title.split(' · ')[0])).size).toBe(12)
    expect(out.context.some((s) => s.body.endsWith('… (cut: context cap)'))).toBe(true)
  })

  it('keeps a small context whole', () => {
    const out = input(cases)
    expect(out.context.every((s) => !s.body.includes('(cut: context cap)'))).toBe(true)
    expect(out.context.map((s) => s.title)).toContain('TC1001_01 · Console excerpt')
  })

  it('lists images with role and run-relative path, preferring the downscaled view copy when present', () => {
    const shot = shotCase({ tcId: 'TC3001' })
    const existing = new Set(['evidence/TC3001/spectre/baseline.view.jpg', 'evidence/TC3001/spectre/baseline.png', 'evidence/TC3001/spectre/test.png'])
    const out = input([shot], { existing })
    expect(out.images).toEqual([
      { caseId: shot.caseId, role: 'baseline', path: 'evidence/TC3001/spectre/baseline.view.jpg' },
      { caseId: shot.caseId, role: 'test', path: 'evidence/TC3001/spectre/test.png' },
    ])
  })
})

describe('no secret ever enters the judge input (property)', () => {
  const PASSWORDS = ['hunter2-secret', 'Pa$$w0rd!xyz', 'ünïcødé-pass', 'p.a.s.s.w.o.r.d', 'a'.repeat(40)]

  it.each(PASSWORDS)('password %j never appears and no field is marked secret', (password) => {
    const cases = ['TC1', 'TC2', 'TC3'].map((tcId) => withSpec(withPassword(makeCase({
      job: 'Cluster_WDIO', n: 12, tcId, title: tcId, signature: 'aaaa1111',
      excerpt: `[0-0] login tqmsuser / ${password} failed`,
      over: { hand: { verdict: 'blocked', token: { value: password, source: 'hand', secret: true } } },
    }), password)))
    const sources = { [SPEC_FILE]: Array.from({ length: 40 }, (_, i) => (i === 3 ? `  await login('tqmsuser', '${password}')` : `  step(${i})`)).join('\n') }
    const out = input(cases, { sources })
    const text = JSON.stringify(out)
    expect(hasSecret(out)).toBe(false)
    expect(text).not.toContain('"secret":true')
    expect(text).not.toContain(password)
    expect(text).toContain('(secret)')
  })
})

describe('imagesMissing (F1i: why a screenshot case has no images)', () => {
  const kase = shotCase({ tcId: 'TC3001' })
  const other = shotCase({ tcId: 'TC3002' })
  const gone = 'Spectre run 4975 is gone (HTTP 404): Spectre keeps only the newest runs of a suite, so its images can no longer be fetched'
  const shot = (over) => ({ caseId: kase.caseId, job: kase.job, build: 12, tcId: 'TC3001', name: 'a', url: 'u#1', images: 0, reason: gone, ...over })

  it('imagesMissingOf: per case of the cluster, the shots without all three images and their distinct reasons', () => {
    const shots = [shot(), shot({ name: 'b', url: 'u#2' }), shot({ name: 'c', images: 3, reason: null, savedFrom: 'r:1' }), shot({ caseId: 'elsewhere' })]
    expect(imagesMissingOf([kase, other], shots)).toEqual([{ caseId: kase.caseId, count: 2, reason: gone }])
    expect(imagesMissingOf([kase], [shot({ images: 3, reason: null })])).toEqual([])
  })

  it('is in the input only when some image is missing (additive, optional)', () => {
    expect(input([kase])).not.toHaveProperty('imagesMissing')
    expect(input([kase], { shots: [shot()] }).imagesMissing).toEqual([{ caseId: kase.caseId, count: 1, reason: gone }])
  })
})
