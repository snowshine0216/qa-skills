import { describe, it, expect } from 'vitest'
import { resolved, sha8 } from '../../../../../lib/qa-review/index.mjs'
import {
  SYNTH_AGENT, SYNTH_INPUT_FILE, SYNTH_MANIFEST_FILE, SYNTH_OUTPUT_FILE, buildSynthInput, buildSynthManifest, synthVersions,
} from '../../lib/judgment/synth.mjs'
import { makeCase } from '../render/fixtures/synthetic.mjs'
import { ruleDecided } from '../render/fixtures/ruleDecided.mjs'

const llmDecided = (kase, cls, note) => ({
  ...kase,
  decision: {
    class: cls, knownRef: null, decidedBy: 'llm:Cluster_WDIO#12:element-not-found:aaaa1111', prior: 'SCRIPT', rulesFired: ['R-SEL-INVALID'],
    llm: { class: cls, confidence: 'high', rationale: 'r', productCorrect: null, scriptReason: null }, guardrails: [],
    handTo: null, couldBeProduct: false, doubt: null, versions: { pack: '0a1b2c3d', judge: 'a1b2c3d4', synth: null, model: 'sonnet' },
    decidedAt: '2026-11-18T02:00:00Z',
  },
  prose: { notes: note, steps: ['Open x as {{login}}'], expect: 'e', actual: 'a', authoredBy: 'llm:g1' },
})

const secretCase = (tcId, sig) => ({
  ...makeCase({ job: 'Cluster_WDIO', n: 12, tcId, title: `Grid ${tcId}`, signature: sig }),
  account: { user: resolved('tqmsuser', 'console:L5'), password: resolved('s3cretPw', 'console:L5', { secret: true }),
    ciUser: resolved('ci', 'console:L5'), webServerUser: resolved('admin', 'console:L5') },
})

const judged = llmDecided(secretCase('TC1', 'aaaa1111'), 'SCRIPT', 'Selector changed; password s3cretPw leaked into the note.')
const rule = ruleDecided(makeCase({ job: 'Env_WDIO', n: 3, tcId: 'TC2', title: 'Env', signature: 'bbbb2222' }))
const undecided = makeCase({ job: 'Env_WDIO', n: 3, tcId: 'TC3', title: 'Pending', signature: 'cccc3333' })
const PREVIOUS = { runId: 'synth:2026-11-16', patternNotes: [{ letter: 'A', text: 'Grid selectors drift.', caseIds: ['synth:2026-11-16:x'] }] }

describe('buildSynthInput (the frozen judgment/in/_synth.json)', () => {
  const input = buildSynthInput({ runId: 'synth:2026-11-18', cases: [judged, rule, undecided], groups: { [judged.caseId]: 'g1' }, previous: PREVIOUS, versions: { synth: 'deadbeef' } })

  it('lists every final decision in public form, in the order given, undecided cases left out', () => {
    expect(input).toMatchObject({ apiVersion: 'qa-review/v1', kind: 'SynthInput', runId: 'synth:2026-11-18', versions: { synth: 'deadbeef' } })
    expect(input.decisions.map((d) => d.caseId)).toEqual([judged.caseId, rule.caseId])
    expect(input.decisions[1]).toEqual({
      caseId: rule.caseId, tcId: 'TC2', job: 'Env_WDIO', build: 3, class: 'ENV', knownRef: null, decidedBy: 'rule:R-ENV-NETWORK',
      signature: 'bbbb2222', group: null, rulesFired: ['R-ENV-NETWORK'], note: 'Base URL unreachable on every attempt.',
    })
    expect(input.decisions[0]).toMatchObject({ group: 'g1', class: 'SCRIPT', decidedBy: expect.stringMatching(/^llm:/), signature: 'aaaa1111' })
  })

  it('carries no secret: no password field and the secret value scrubbed from note text', () => {
    const text = JSON.stringify(input)
    expect(text).not.toContain('s3cretPw')
    expect(text).not.toMatch(/"password"|"account"|"secret"/)
    expect(input.decisions[0].note).toBe('Selector changed; password (secret) leaked into the note.')
  })

  it('carries the previous run\'s pattern notes, or null when there was no earlier run', () => {
    expect(input.previous).toEqual(PREVIOUS)
    expect(buildSynthInput({ runId: 'synth:2026-11-18', cases: [rule], previous: null, versions: { synth: 'deadbeef' } }).previous).toBeNull()
  })

  it('states the output limits the validator applies', () => {
    expect(input.limits).toEqual({ noteChars: 400, headlineChars: 200, maxNotes: 26 })
  })
})

describe('buildSynthManifest', () => {
  const m = buildSynthManifest({ runId: 'synth:2026-11-18', runDir: '/data/run' })

  it('has ONE request for automation-review-synth with label, task and the absolute output file', () => {
    expect(m).toMatchObject({ apiVersion: 'automation-review/v1', kind: 'SynthManifest', stage: 'synth', runId: 'synth:2026-11-18', runDir: '/data/run',
      resume: 'bash skills/automation-review/scripts/run.sh resume --run /data/run' })
    expect(m.requests).toHaveLength(1)
    const [r] = m.requests
    expect(r.dispatch.agentName).toBe(SYNTH_AGENT)
    expect(r.dispatch.model).toBeUndefined()
    expect(r.dispatch.args).toMatchObject({ label: 'synth', output_file: `/data/run/${SYNTH_OUTPUT_FILE}` })
    expect(r.dispatch.args.task).toContain(`/data/run/${SYNTH_INPUT_FILE}`)
    expect(r.dispatch.args.task).toContain(`/data/run/${SYNTH_OUTPUT_FILE}`)
    expect(r).toMatchObject({ input: SYNTH_INPUT_FILE, output: SYNTH_OUTPUT_FILE })
  })

  it('names the run-relative files', () => {
    expect([SYNTH_INPUT_FILE, SYNTH_OUTPUT_FILE, SYNTH_MANIFEST_FILE]).toEqual(['judgment/in/_synth.json', 'judgment/out/_synth.json', 'judgment/synth-manifest.json'])
  })
})

describe('synthVersions', () => {
  it('is the sha8 of the synth agent file', () => {
    expect(synthVersions('agent text')).toEqual({ synth: sha8('agent text') })
  })
})
