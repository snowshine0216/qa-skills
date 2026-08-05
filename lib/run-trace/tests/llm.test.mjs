// The llm record and its cross-process fold.
//
// The one hard fact these tests exist to pin: THE LLM CALL HAPPENS OUTSIDE
// NODE. Node writes a manifest and exits; the agent dispatches the subagent;
// `--resume` re-enters a fresh process which finds the output already on disk.
// The two ends of one call are therefore written by two different OS processes
// into an append-only file, and a reader must still see ONE call.
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  LLM_LIFECYCLES,
  attachVerdicts,
  buildLlmCompletion,
  buildLlmDispatch,
  classifyTokens,
  deriveCallId,
  foldLlmRecords,
  llmCallsFromManifest,
} from '../llm.mjs'
import { buildGateRecord, recordKeyOf } from '../events.mjs'
import { validateRecord, isUnmeasurable, measured } from '../schema.mjs'

const FIXTURES = resolve(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'bcin8194-phase4a')
const read = (name) => readFileSync(join(FIXTURES, name), 'utf8')

const BASE = { runId: '20260724T084616Z-bd9fc994', stage: 'phase4a', attempt: 1 }
const DISPATCH_TS = '2026-07-24T10:18:17.913Z'
const COMPLETE_TS = '2026-07-24T10:39:46.958Z'

describe('deriveCallId — the join across the process boundary', () => {
  const call = { stage: 'phase4a', attempt: 1, agentId: 'phase4a', outputPath: '/abs/run/phase4a_output_r1.md' }

  it('is derived only from what BOTH processes hold, so the halves agree', () => {
    // The dispatching process has no output; the resuming process has no
    // manifest write. These four are the intersection, and they are the same
    // arguments runSingleAgent is called with on both sides.
    expect(deriveCallId(call)).toBe(deriveCallId({ ...call }))
    expect(deriveCallId(call)).toBe('phase4a::1::phase4a::phase4a_output_r1.md')
  })

  it('opens with the SAME `<stage>::<attempt>` key the stage rows join on', () => {
    const id = deriveCallId(call)
    const key = recordKeyOf({ stage: 'phase4a', attempt: 1 })
    expect(id.startsWith(`${key}::`)).toBe(true)
  })

  it('uses the output BASENAME, so a run dir that moved does not fork the id', () => {
    // S0 migrated flat feature dirs into runs/<run-id>/. An absolute path in a
    // pre-migration manifest and the same artifact under the new layout are
    // one call, not two.
    expect(deriveCallId({ ...call, outputPath: '/somewhere/else/phase4a_output_r1.md' }))
      .toBe(deriveCallId(call))
  })

  it('separates the rounds of one attempt — phase5a re-dispatches r1, r2, r3 all under attempt 1', () => {
    const r1 = deriveCallId({ stage: 'phase5a', attempt: 1, agentId: 'phase5a', outputPath: 'phase5a_review_output_r1.md' })
    const r2 = deriveCallId({ stage: 'phase5a', attempt: 1, agentId: 'phase5a', outputPath: 'phase5a_review_output_r2.md' })
    expect(r1).not.toBe(r2)
  })

  it('separates the fan-out agents of one phase', () => {
    const ids = ['jira', 'confluence', 'figma', 'github'].map((agentId) =>
      deriveCallId({ stage: 'phase1', attempt: 1, agentId, outputPath: `phase1_${agentId}_output.md` }))
    expect(new Set(ids).size).toBe(4)
  })

  it('normalizes the attempt through the cost-tracker rule, never a private copy', () => {
    expect(deriveCallId({ ...call, attempt: 0 })).toBe(deriveCallId({ ...call, attempt: 1 }))
  })
})

describe('llmCallsFromManifest — over BCIN-8194\'s real phase4a manifest', () => {
  const manifest = JSON.parse(read('orch-phase4a-phase4a-manifest.json'))
  const calls = llmCallsFromManifest(manifest, { stage: 'phase4a', attempt: 1 })

  it('reads one call per manifest request', () => {
    expect(calls).toHaveLength(1)
  })

  it('recovers the triple: manifest request -> output file -> .prompt.txt sidecar', () => {
    const [call] = calls
    expect(call.agentId).toBe('phase4a')
    expect(basename(call.outputPath)).toBe('phase4a_output_r1.md')
    expect(call.promptPath).toBe(`${call.outputPath}.prompt.txt`)
    expect(basename(call.promptPath)).toBe('phase4a_output_r1.md.prompt.txt')
  })

  it('reports the ABSENT agentName as null — this manifest genuinely carries none', () => {
    expect(calls[0].agentName).toBeNull()
  })

  it('recovers the four fan-out agents from a phase1-shaped manifest', () => {
    const fanout = { requests: ['jira', 'confluence', 'figma', 'github'].map((label) => ({
      openclaw: { args: { label, output_file: `/run/phase1_${label}_output.md`, task: 'x' } },
    })) }
    expect(llmCallsFromManifest(fanout, { stage: 'phase1', attempt: 1 }).map((c) => c.agentId))
      .toEqual(['jira', 'confluence', 'figma', 'github'])
  })

  it('keeps an agentName when the manifest declares one', () => {
    const withAgent = { requests: [{ openclaw: { agentName: 'qa-spine-resolver', args: { label: 'spine-BCIN-8194', output_file: '/run/coverage_spine.json' } } }] }
    expect(llmCallsFromManifest(withAgent, { stage: 'phase2_5', attempt: 1 })[0].agentName)
      .toBe('qa-spine-resolver')
  })

  it('never throws on a malformed manifest — it yields no calls', () => {
    for (const bad of [null, {}, { requests: null }, { requests: [{}] }, { requests: [{ openclaw: {} }] }]) {
      expect(() => llmCallsFromManifest(bad, { stage: 'phase4a', attempt: 1 })).not.toThrow()
      expect(llmCallsFromManifest(bad, { stage: 'phase4a', attempt: 1 })).toEqual([])
    }
  })
})

describe('classifyTokens — a reported zero is not a measurement', () => {
  it('prefers an exact structured usage sidecar over Markdown or estimates', () => {
    const usageSidecarText = JSON.stringify({
      schema_version: 1,
      source: 'exact',
      input_tokens: 321,
      output_tokens: 654,
      cache_read_tokens: 12,
      cache_creation_tokens: 3,
    })
    expect(classifyTokens({ outputText: 'fragment body', promptText: 'prompt', usageSidecarText })).toEqual({
      tokenSource: 'exact',
      tokens: measured({ input: 321, output: 654, cache_read: 12, cache_creation: 3 }),
    })
  })

  it('accepts an explicitly estimated structured usage sidecar without calling it exact', () => {
    const usageSidecarText = JSON.stringify({
      schema_version: 1,
      source: 'estimated',
      input_tokens: 25,
      output_tokens: 50,
      cache_read_tokens: 0,
      cache_creation_tokens: 0,
    })
    expect(classifyTokens({ outputText: 'different body', promptText: 'different prompt', usageSidecarText })).toEqual({
      tokenSource: 'estimated',
      tokens: measured({ input: 25, output: 50, cache_read: 0, cache_creation: 0 }),
    })
  })

  it('reports parsed non-zero usage as `reported`', () => {
    const output = '# Draft\n\n## Usage\n\n- input_tokens: 120\n- output_tokens: 4000\n'
    expect(classifyTokens({ outputText: output, promptText: 'p' })).toEqual({
      tokenSource: 'reported',
      tokens: measured({ input: 120, output: 4000, cache_read: 0, cache_creation: 0 }),
    })
  })

  it('falls through to an ESTIMATE on the all-zero block BCIN-8194 actually produced', () => {
    // The real phase4a output declares every counter as 0. Treating that as a
    // measurement would put "this call cost 0 tokens" on a dashboard.
    const output = read('phase4a_output_r1.md')
    expect(output).toContain('- output_tokens: 0')
    const { tokens, tokenSource } = classifyTokens({ outputText: output, promptText: read('phase4a_output_r1.md.prompt.txt') })
    expect(tokenSource).toBe('estimated')
    expect(tokens.value.output).toBeGreaterThan(0)
    expect(tokens.value.input).toBeGreaterThan(0)
  })

  it('estimates input from the prompt sidecar, which is the only input signal there is', () => {
    const withSidecar = classifyTokens({ outputText: 'body', promptText: 'x'.repeat(4000) })
    const withoutSidecar = classifyTokens({ outputText: 'body', promptText: null })
    expect(withSidecar.tokens.value.input).toBe(1000)
    expect(withoutSidecar.tokens.value.input).toBe(0)
  })

  it('an unreadable output is UNMEASURABLE with a reason — not zero, and not null', () => {
    const { tokens, tokenSource } = classifyTokens({ outputText: null, promptText: 'p' })
    expect(isUnmeasurable(tokens)).toBe(true)
    expect(tokens.reason).toMatch(/output/)
    expect(tokenSource).toBeNull()
  })
})

describe('the two halves fold into ONE record', () => {
  const call = {
    ...BASE,
    callId: deriveCallId({ ...BASE, agentId: 'phase4a', outputPath: '/run/phase4a_output_r1.md' }),
    agentName: null,
    model: measured('sonnet'),
    modelSource: 'declared',
    manifestPath: '/run/.orch-phase4a-phase4a-manifest.json',
    promptPath: '/run/phase4a_output_r1.md.prompt.txt',
    outputPath: '/run/phase4a_output_r1.md',
  }
  const dispatch = buildLlmDispatch({ ...call, timestamp: DISPATCH_TS })
  const completion = buildLlmCompletion({
    ...call,
    timestamp: COMPLETE_TS,
    tokens: measured({ input: 9232, output: 1369, cache_read: 0, cache_creation: 0 }),
    tokenSource: 'estimated',
  })

  it('both halves are valid records and both are `llm` kind', () => {
    expect(validateRecord(dispatch)).toEqual([])
    expect(validateRecord(completion)).toEqual([])
    expect([dispatch.kind, completion.kind]).toEqual(['llm', 'llm'])
  })

  it('both halves carry the SAME call_id — that is the whole join', () => {
    expect(dispatch.call_id).toBe(completion.call_id)
  })

  it('uses a lifecycle vocabulary DISJOINT from the stage lifecycle, so no reader confuses them', () => {
    expect(LLM_LIFECYCLES).toEqual(['dispatched', 'completed', 'failed'])
    expect(LLM_LIFECYCLES).not.toContain('open')
    expect(LLM_LIFECYCLES).not.toContain('close')
  })

  it('folds two rows written by two processes into ONE record, not two halves', () => {
    const folded = foldLlmRecords([dispatch, completion])
    expect(folded).toHaveLength(1)
    expect(folded[0]).toMatchObject({
      kind: 'llm',
      call_id: dispatch.call_id,
      lifecycle: 'completed',
      manifest_path: call.manifestPath,
      prompt_path: call.promptPath,
      output_path: call.outputPath,
      token_source: 'estimated',
    })
    expect(folded[0].halves).toEqual(['dispatched', 'completed'])
  })

  it('never downgrades a dispatch receipt requirement when a later half sees a changed manifest', () => {
    const requiredDispatch = { ...dispatch, receipt_required: true }
    const legacyCompletion = { ...completion, receipt_required: false }

    expect(foldLlmRecords([requiredDispatch, legacyCompletion])[0].receipt_required).toBe(true)
  })

  it('keeps an ambiguous dispatch marker fail-closed when a later half claims legacy', () => {
    const ambiguousDispatch = { ...dispatch, receipt_required: null }
    const legacyCompletion = { ...completion, receipt_required: false }

    expect(foldLlmRecords([ambiguousDispatch, legacyCompletion])[0].receipt_required).toBeNull()
  })

  it('keeps the dispatched attempt prompt when completion observes a promoted master output', () => {
    const runDir = '/run/20260802T122459Z-361688b5'
    const fcaCallId = 'execution::1::unit::campaign_fcaab110:master::1'
    const attemptOutput = `${runDir}/scenarios/campaign_fcaab110:master/attempts/1/result.json`
    const masterOutput = `${runDir}/scenarios/campaign_fcaab110:master/result.json`
    const improvementOutput = `${runDir}/improvement_suggestions.md`
    const improvementCallId = 'suggestion_generation::1::improvement-suggester::improvement_suggestions.md'
    const fcaDispatch = buildLlmDispatch({
      ...call, stage: 'execution', callId: fcaCallId, timestamp: DISPATCH_TS,
      promptPath: `${attemptOutput}.prompt.txt`, outputPath: attemptOutput,
    })
    const fcaCompletion = buildLlmCompletion({
      ...call, stage: 'execution', callId: fcaCallId, timestamp: COMPLETE_TS,
      manifestPath: null, promptPath: `${masterOutput}.prompt.txt`, outputPath: masterOutput,
      tokens: measured({ input: 6139, output: 541 }), tokenSource: 'estimated_chars_div_4',
    })
    const improvementDispatch = buildLlmDispatch({
      ...call, stage: 'suggestion_generation', callId: improvementCallId, timestamp: DISPATCH_TS,
      promptPath: `${improvementOutput}.prompt.txt`, outputPath: improvementOutput,
    })
    const improvementCompletion = buildLlmCompletion({
      ...call, stage: 'suggestion_generation', callId: improvementCallId, timestamp: COMPLETE_TS,
      promptPath: `${improvementOutput}.prompt.txt`, outputPath: improvementOutput,
      tokens: measured({ input: 374, output: 983 }), tokenSource: 'estimated',
    })

    const [fca, improvement] = foldLlmRecords([
      fcaDispatch, fcaCompletion, improvementDispatch, improvementCompletion,
    ])

    expect(fca).toMatchObject({
      prompt_path: `${attemptOutput}.prompt.txt`,
      output_path: masterOutput,
      tokens: measured({ input: 6139, output: 541 }),
    })
    expect(improvement).toMatchObject({
      prompt_path: `${improvementOutput}.prompt.txt`,
      output_path: improvementOutput,
      tokens: measured({ input: 374, output: 983 }),
    })
  })

  it('the folded record is still a valid record — the reducer can re-emit it', () => {
    expect(validateRecord(foldLlmRecords([dispatch, completion])[0])).toEqual([])
  })

  it('keeps both timestamps and derives the wall-clock the call actually took', () => {
    const [folded] = foldLlmRecords([dispatch, completion])
    expect(folded.dispatched_ts).toBe(DISPATCH_TS)
    expect(folded.completed_ts).toBe(COMPLETE_TS)
    // 10:18:17.913 -> 10:39:46.958, the real phase4a span in BCIN-8194.
    expect(folded.duration_ms).toBe(1289045)
  })

  it('normalizes a historical raw completion model instead of erasing the measured dispatch model', () => {
    const historicalCompletion = { ...completion, model: 'claude-opus-4-7' }
    const [folded] = foldLlmRecords([dispatch, historicalCompletion])
    expect(folded.model).toEqual(measured('claude-opus-4-7'))
  })

  it('a dispatch with NO completion is one record that says the output was never observed', () => {
    const [folded] = foldLlmRecords([dispatch])
    expect(folded.lifecycle).toBe('dispatched')
    expect(folded.halves).toEqual(['dispatched'])
    expect(isUnmeasurable(folded.tokens)).toBe(true)
    expect(folded.tokens.reason).toMatch(/not .*complet|no completion/i)
    expect(folded.completed_ts).toBeNull()
    expect(folded.duration_ms).toBeNull()
  })

  it('a completion with no dispatch still folds to one record — instrumentation can land mid-run', () => {
    const [folded] = foldLlmRecords([completion])
    expect(folded.lifecycle).toBe('completed')
    expect(folded.halves).toEqual(['completed'])
    expect(folded.tokens).toEqual(measured({ input: 9232, output: 1369, cache_read: 0, cache_creation: 0 }))
  })

  it('normalizes a raw model on a completion-only historical record', () => {
    const [folded] = foldLlmRecords([{ ...completion, model: 'sonnet' }])
    expect(folded.model).toEqual(measured('sonnet'))
  })

  it('is idempotent over a repeated completion — a cached-output resume re-enters the same call', () => {
    expect(foldLlmRecords([dispatch, completion, completion, completion])).toHaveLength(1)
  })

  it('keeps genuinely different calls apart', () => {
    const other = buildLlmDispatch({ ...call, callId: 'phase4b::1::phase4b::phase4b_output_r1.md', stage: 'phase4b', timestamp: DISPATCH_TS })
    expect(foldLlmRecords([dispatch, completion, other])).toHaveLength(2)
  })

  it('ignores records of every other kind', () => {
    const gate = buildGateRecord({ ...BASE, timestamp: COMPLETE_TS, gate: 'post_validation', verdict: 'pass' })
    expect(foldLlmRecords([dispatch, gate, completion])).toHaveLength(1)
  })

  it('a failed in-process call folds as `failed`, carrying the reason', () => {
    const failed = buildLlmCompletion({ ...call, timestamp: COMPLETE_TS, lifecycle: 'failed', reason: 'bridge timed out after 300000ms' })
    const [folded] = foldLlmRecords([dispatch, failed])
    expect(folded.lifecycle).toBe('failed')
    expect(folded.reason).toBe('bridge timed out after 300000ms')
  })
})

describe('attachVerdicts — the verdict lives in a gate record, not in the llm row', () => {
  const call = { ...BASE, callId: 'phase4a::1::phase4a::phase4a_output_r1.md', outputPath: '/run/phase4a_output_r1.md' }
  const folded = foldLlmRecords([
    buildLlmDispatch({ ...call, timestamp: DISPATCH_TS }),
    buildLlmCompletion({ ...call, timestamp: COMPLETE_TS, tokens: measured({ input: 1, output: 2 }), tokenSource: 'reported' }),
  ])

  it('leaves the verdict UNMEASURABLE when nothing has judged the output yet', () => {
    // Post-validation runs AFTER the spawn returns, so at the moment the
    // completion row is written no verdict exists. Writing one would be a guess.
    expect(isUnmeasurable(folded[0].verdict)).toBe(true)
    expect(folded[0].verdict.reason).toMatch(/gate record/)
  })

  it('fills it from the gate record for the same `<stage>::<attempt>`', () => {
    const gate = buildGateRecord({ ...BASE, timestamp: COMPLETE_TS, gate: 'post_validation', verdict: 'pass' })
    expect(attachVerdicts(folded, [gate])[0].verdict).toEqual(measured('pass'))
  })

  it('takes the LAST gate verdict for the key — a re-validated round supersedes', () => {
    const gates = [
      buildGateRecord({ ...BASE, timestamp: DISPATCH_TS, gate: 'post_validation', verdict: 'fail' }),
      buildGateRecord({ ...BASE, timestamp: COMPLETE_TS, gate: 'post_validation', verdict: 'pass' }),
    ]
    expect(attachVerdicts(folded, gates)[0].verdict).toEqual(measured('pass'))
  })

  it('does not borrow a verdict from a different stage or attempt', () => {
    const foreign = buildGateRecord({ ...BASE, stage: 'phase4b', timestamp: COMPLETE_TS, gate: 'post_validation', verdict: 'pass' })
    expect(isUnmeasurable(attachVerdicts(folded, [foreign])[0].verdict)).toBe(true)
  })

  it('never mutates the folded records it is given', () => {
    const snapshot = JSON.stringify(folded)
    attachVerdicts(folded, [buildGateRecord({ ...BASE, timestamp: COMPLETE_TS, gate: 'g', verdict: 'pass' })])
    expect(JSON.stringify(folded)).toBe(snapshot)
  })
})

describe('purity', () => {
  it('is deterministic — same input, byte-identical output twice', () => {
    const input = { ...BASE, timestamp: DISPATCH_TS, callId: 'phase4a::1::a::b.md' }
    expect(JSON.stringify(buildLlmDispatch(input))).toBe(JSON.stringify(buildLlmDispatch(input)))
  })

  it('never mutates its input', () => {
    const input = { ...BASE, timestamp: DISPATCH_TS, callId: 'phase4a::1::a::b.md' }
    const snapshot = JSON.parse(JSON.stringify(input))
    buildLlmDispatch(input)
    buildLlmCompletion(input)
    expect(input).toEqual(snapshot)
  })
})

describe('the folded record keeps the full record shape', () => {
  // S6 reduces over these. A key that silently disappears because its value
  // happened to be null on the half that seeded the fold is a field that reads
  // as "this record predates the field" rather than "this value is absent" —
  // and the two call for different action.
  const call = { ...BASE, callId: 'phase4a::1::phase4a::o.md', outputPath: '/run/o.md', agentName: null }
  const dispatch = buildLlmDispatch({ ...call, timestamp: DISPATCH_TS })

  it('a dispatch-only fold carries every key the half itself carries', () => {
    const [folded] = foldLlmRecords([dispatch])
    for (const key of Object.keys(dispatch)) {
      expect(folded, `folded record lost ${key}`).toHaveProperty(key)
    }
  })

  it('keeps a null-valued field as an explicit null, not as a missing key', () => {
    const [folded] = foldLlmRecords([dispatch])
    expect(dispatch.agent_name).toBeNull()
    expect(Object.prototype.hasOwnProperty.call(folded, 'agent_name')).toBe(true)
    expect(folded.agent_name).toBeNull()
  })
})
