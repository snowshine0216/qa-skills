// The retrieval-self-citation eval case (plan S11 §3, S10 finding #8).
//
// FIRST CONSUMER OF lib/eval-harness. Four handoffs recorded blind spot 8 as
// "no lib/eval-harness consumer exists", which read as though the harness did
// not. It does, and it is substantial — judge, metrics, gates, guardrails,
// runCase, runBatch, reporter, cost, adapter, schema, each tested. What was
// missing was anything calling it. This is that.
//
// ONE STAGE, NO SUBAGENT, NO LLM. The stage reads a run's retrieval evidence
// off disk and scores it with the pure scorer. That is the whole case: it
// measures a property of a run that already happened, so it costs nothing to
// run and is reproducible from committed fixtures.
//
// NO GATE, deliberately. §4 of the prompt is explicit and it is right: whether
// a run should FAIL because it cited itself is a policy nobody has decided, and
// deciding it silently inside an eval case is the wrong place. `gates: {}`, and
// the verdict is `pass` whenever the case could be scored at all — the number
// is the output, not a judgement.
import { readFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineAdapter } from '../adapter.mjs'
import { scoreRetrievalSelfCitation } from '../retrievalSelfCitation.mjs'

const __dirname = dirname(fileURLToPath(import.meta.url))

export const defaultCasesPath = resolve(__dirname, 'retrievalSelfCitation.cases.json')

const STAGE_ID = 'retrieval_self_citation'

const NO_TOKENS = { input: 0, output: 0, total: 0, cache_read: 0, cache_creation: 0 }

export const adapter = defineAdapter({
  name: 'retrieval-self-citation',
  version: '1.0.0',
  stages: [{ id: STAGE_ID, retryable: false }],

  // The fixture is a JSON document `{ feature_key, retrieved: [...] }` — the
  // retrieval evidence one run received. Read here, at the edge, so the scorer
  // stays a pure function of what it was handed.
  loadCase: async ({ caseDef, fixtureDir }) => {
    const path = resolve(fixtureDir ?? caseDef.fixture)
    const evidence = JSON.parse(await readFile(path, 'utf8'))
    return {
      featureKey: evidence.feature_key ?? caseDef.featureId ?? caseDef.id,
      retrieved: evidence.retrieved,
      fixturePath: path,
    }
  },

  runStage: async ({ stageId, caseCtx }) => {
    if (stageId !== STAGE_ID) {
      return { ok: false, durationMs: 0, tokens: NO_TOKENS, cost_usd: 0, model: null, judge: null,
        evaluation: { missing: true, validators: [], notes: `unknown stage: ${stageId}` } }
    }

    const scored = scoreRetrievalSelfCitation({ featureKey: caseCtx.featureKey, retrieved: caseCtx.retrieved })

    // `ok` tracks whether the case could be SCORED, not whether the score was
    // good. An unmeasurable case is a hole in the evidence and should show up
    // as one; a measured 0.0 is a finding and should show up as a number.
    return {
      ok: scored.measurable,
      durationMs: 0,
      tokens: NO_TOKENS,
      cost_usd: 0,
      model: null,
      judge: null,
      evaluation: {
        missing: !scored.measurable,
        validators: [{
          id: 'retrieval_is_scoreable',
          ok: scored.measurable,
          detail: scored.reason ?? `${scored.independent.length}/${scored.counted} retrieved articles are independent`,
        }],
        // The numbers the report carries. Named rather than summarised: which
        // articles were self-cited is the actionable half, and a bare 0.67
        // tells nobody which one to look at.
        self_citation: {
          score: scored.score,
          measurable: scored.measurable,
          retrieved_total: scored.retrieved_total,
          counted: scored.counted,
          self_cited: scored.self_cited.map((row) => row.id),
          independent: scored.independent.map((row) => row.id),
          unknown_provenance: scored.unknown.map((row) => row.id),
        },
      },
    }
  },

  guardrails: {},
  // Empty ON PURPOSE — see the header. Whether self-citation should fail a run
  // is an unmade policy decision, and an eval case is the wrong place to make it.
  gates: {},
})
