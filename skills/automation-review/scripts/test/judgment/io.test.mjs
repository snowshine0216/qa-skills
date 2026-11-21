import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { resolved, sha8, slug } from '../../../../../lib/qa-review/index.mjs'
import { judgeContext } from '../../lib/adapters/wdio-jenkins/judgeContext.mjs'
import { JUDGE_AGENT_PATH, prepareJudgment, readJudgeSources } from '../../lib/judgment/io.mjs'
import { judgeGroupKey } from '../../lib/judgment/cluster.mjs'
import { makeCase } from '../render/fixtures/synthetic.mjs'
import { PNG_1X1, shotCase } from '../render/fixtures/shots.mjs'

const PASSWORD = 'hunter2-io-secret'
const AGENT = '---\nname: automation-review-judge\ndescription: d\nmodel: sonnet\n---\n\nClassify.\n'
const SPEC_FILE = 'evidence/_spec/0123abcd/tests/wdio/specs/a.spec.js'

let runDir
const put = (rel, content) => { mkdirSync(dirname(join(runDir, rel)), { recursive: true }); writeFileSync(join(runDir, rel), content) }
const readJson = (rel) => JSON.parse(readFileSync(join(runDir, rel), 'utf8'))

const secretCase = (tcId, extra = {}) => ({
  ...makeCase({ job: 'Cluster_WDIO', n: 12, tcId, title: tcId, signature: 'aaaa1111', excerpt: `login u / ${PASSWORD}` }),
  account: { user: resolved('u', 'console:L1'), password: resolved(PASSWORD, 'console:L1', { secret: true }), ciUser: resolved('ci', 'console:L1'), webServerUser: resolved('w', 'console:L1') },
  specRefs: { itBlock: { path: 'tests/wdio/specs/a.spec.js', file: SPEC_FILE, from: 1, to: 3 }, helpers: [] },
  ...extra,
})

const inputOf = (kase) => `judgment/in/${slug(judgeGroupKey(kase))}.json`

beforeEach(() => {
  runDir = realpathSync(mkdtempSync(join(tmpdir(), 'judgment-io-')))
  put('agents/judge.agent.md', AGENT)
  put(SPEC_FILE, `it('[TC1] x', async () => {\n  await login('u', '${PASSWORD}')\n})\n`)
  put('rules.json', JSON.stringify({ pack: { path: 'rules/wdio-jenkins.json', sha: '41d2ddc5' }, pending: [] }))
  put('history.json', JSON.stringify({ kind: 'History', cases: {} }))
})
afterEach(() => rmSync(runDir, { recursive: true, force: true }))

describe('readJudgeSources', () => {
  it('reads the saved spec sources named by specRefs, ignoring unsafe or missing paths', async () => {
    const odd = secretCase('TC2', { specRefs: { itBlock: { file: '../outside.js', from: 1, to: 2 }, helpers: [{ file: '/etc/passwd', from: 1, to: 2 }, { file: 'evidence/_spec/x/missing.js', from: 1, to: 2 }] } })
    const sources = await readJudgeSources(runDir, [secretCase('TC1'), odd])
    expect(Object.keys(sources)).toEqual([SPEC_FILE])
  })
})

describe('prepareJudgment (I/O edge)', () => {
  const prepare = (cases) => prepareJudgment({ runDir, runId: 'synth:2026-11-18', cases, contextOf: judgeContext, agentPath: join(runDir, 'agents/judge.agent.md') })

  it('writes one frozen input per cluster and the manifest, and returns the counts', async () => {
    const shot = shotCase({ tcId: 'TC3001' })
    for (const role of ['baseline', 'test', 'diff']) put(`evidence/TC3001/spectre/${role}.png`, PNG_1X1)
    put('evidence/TC3001/spectre/test.view.jpg', 'jpeg')
    const out = await prepare([secretCase('TC1'), secretCase('TC2'), shot])
    expect(out.manifestPath).toBe(join(runDir, 'judgment/manifest.json'))
    expect(readdirSync(join(runDir, 'judgment/in')).map((f) => `judgment/in/${f}`).sort()).toEqual([inputOf(secretCase('TC1')), inputOf(shot)])
    const manifest = readJson('judgment/manifest.json')
    expect(manifest.requests.map((r) => [r.cluster, r.cases, r.images])).toEqual([[judgeGroupKey(secretCase('TC1')), 2, 0], [judgeGroupKey(shot), 1, 3]])
    const shotInput = readJson(inputOf(shot))
    expect(shotInput.images.map((i) => i.path)).toEqual(['evidence/TC3001/spectre/baseline.png', 'evidence/TC3001/spectre/test.view.jpg', 'evidence/TC3001/spectre/diff.png'])
    expect(shotInput.versions).toEqual({ pack: '41d2ddc5', judge: sha8(AGENT), model: 'sonnet' })
    expect(out.report).toMatchObject({ pendingCases: 3, clusters: 2, splitClusters: 0, requests: 2, manifest: out.manifestPath,
      imagesPerRequest: { min: 0, median: 0, max: 3 }, versions: shotInput.versions })
    expect(out.report.inputKB.min).toBeGreaterThan(0)
  })

  it('puts the spec source in the context and no password anywhere under judgment/', async () => {
    await prepare([secretCase('TC1'), secretCase('TC2')])
    const input = readJson(inputOf(secretCase('TC1')))
    expect(input.context.some((s) => s.title.startsWith('TC1 · it block'))).toBe(true)
    const all = readdirSync(join(runDir, 'judgment'), { recursive: true }).filter((f) => f.endsWith('.json')).map((f) => readFileSync(join(runDir, 'judgment', f), 'utf8')).join('\n')
    expect(all).not.toContain(PASSWORD)
    expect(all).not.toContain('"secret": true')
  })

  it('reads versions.pack from rules.json and the priors of the pending cases', async () => {
    const a = secretCase('TC1')
    put('rules.json', JSON.stringify({ pack: { path: 'rules/wdio-jenkins.json', sha: 'feedf00d' }, pending: [{ caseId: a.caseId, prior: 'SCRIPT', rulesFired: ['R-SEL-INVALID'] }] }))
    await prepare([a])
    expect(readJson(inputOf(secretCase('TC1')))).toMatchObject({ versions: { pack: 'feedf00d' }, priors: { [a.caseId]: { prior: 'SCRIPT', rulesFired: ['R-SEL-INVALID'] } } })
  })

  it('passes run.json gather.spectre on, so a case whose images could not be fetched says why (imagesMissing); no run.json, no field', async () => {
    const shot = shotCase({ tcId: 'TC3001' })
    await prepare([shot])
    expect(readJson(inputOf(shot))).not.toHaveProperty('imagesMissing')
    put('run.json', JSON.stringify({ gather: { spectre: [{ caseId: shot.caseId, tcId: 'TC3001', images: 0, reason: 'Spectre run 4 is gone (HTTP 404)' }] } }))
    await prepare([shot])
    expect(readJson(inputOf(shot)).imagesMissing).toEqual([{ caseId: shot.caseId, count: 1, reason: 'Spectre run 4 is gone (HTTP 404)' }])
  })

  it('defaults to the repo judge agent file', () => {
    expect(JUDGE_AGENT_PATH.endsWith('.github/agents/automation-review-judge.agent.md')).toBe(true)
  })
})
