// TEST SEAM ONLY (CLAUDE.md "Spawn Bridge": TEST_SPAWN_OUTPUT_MODE=materialize is the only
// non-AI seam). A deterministic stand-in for the judge so a pipeline test runs run → resume →
// rendered without an agent (stubOutput for the judge, stubSynthOutput for the synthesizer).
// Production paths call it only when isMaterializeMode(env).
// Pure. The stub classifies by the rule prior, never by evidence:
//   prior SCRIPT        → SCRIPT, scriptReason flaky-retries (retry-flaky signal) or selector-changed
//   prior POSSIBLE PROD → POSSIBLE PROD with a full STR built from the case (open URL or its
//                         UNRESOLVED marker as {{login}}, the spec actions numbered, Expect <expected>)
//   no prior            → NOT ASSESSED
// Confidence is medium (G2 never fires); visual is a fixed "not looked at" text for a case
// with images (null otherwise); text from the case is neutralized
// (angle brackets, double braces) and cut to the judge field limits.
import { CLASS_ORDER, display, isResolved } from '../../../../../lib/qa-review/index.mjs'
import { JUDGE_FIELD_LIMITS as L } from './limits.mjs'
import { LOGIN_TOKEN } from './proseRules.mjs'
import { safeText } from './resultRules.mjs'

export const isMaterializeMode = (env) => env?.TEST_SPAWN_OUTPUT_MODE === 'materialize'

const MAX_ACTIONS = L['prose.steps'] - 2
const clean = (text, max) => safeText(text, max)

const hasSignal = (kase, id) => (kase.signals ?? []).some((s) => s.id === id)
const actionsOf = (kase) => (isResolved(kase.actions) && Array.isArray(kase.actions.value) ? kase.actions.value.slice(0, MAX_ACTIONS) : [])
const expectedOf = (kase) => (isResolved(kase.expected) ? String(kase.expected.value) : 'UNRESOLVED — need the expected result')
const actualOf = (kase) => kase.attempts?.[0]?.message ?? display(kase.actual)

const OPEN_AS = ` as ${LOGIN_TOKEN}`
const openStep = (kase) => `Open ${clean(display(kase.openUrl), L['prose.steps[]'] - 'Open '.length - OPEN_AS.length)}${OPEN_AS}`

const strSteps = (kase) => {
  const actions = actionsOf(kase).map((a, i) => clean(`${i + 1}. ${a}`, L['prose.steps[]']))
  return [openStep(kase), ...actions, clean(`${actions.length + 1}. Expect ${expectedOf(kase)}`, L['prose.steps[]'])]
}

const CALLS = Object.freeze({
  SCRIPT: (kase) => ({ class: 'SCRIPT', scriptReason: hasSignal(kase, 'retry-flaky') ? 'flaky-retries' : 'selector-changed', steps: strSteps(kase) }),
  'POSSIBLE PROD': (kase) => ({ class: 'POSSIBLE PROD', scriptReason: null, steps: strSteps(kase) }),
})
const notAssessed = () => ({ class: 'NOT ASSESSED', scriptReason: null, steps: [] })

const STUB_VISUAL = Object.freeze({
  baseline: 'Materialized test stub: the baseline image was not looked at.',
  test: 'Materialized test stub: the test image was not looked at.',
  difference: 'Materialized test stub: no comparison was made.',
})
const visualOf = (input, kase) => ((input.images ?? []).some((i) => i.caseId === kase.caseId) ? { ...STUB_VISUAL } : null)

const stubResult = (input) => (kase) => {
  const prior = input.priors?.[kase.caseId]?.prior ?? null
  const call = (CALLS[prior] ?? notAssessed)(kase)
  return {
    caseId: kase.caseId, class: call.class, alternative: null, confidence: 'medium',
    rationale: `Materialized test stub (TEST_SPAWN_OUTPUT_MODE=materialize): classified by the rule prior ${prior ?? 'none'}; no agent ran.`,
    productCorrect: null, scriptReason: call.scriptReason, couldBeProduct: false, suggestKnown: null, visual: visualOf(input, kase),
    prose: {
      title: clean(display(kase.title), L['prose.title']),
      notes: `Materialized test stub: ${call.class} by the rule prior ${prior ?? 'none'}.`,
      steps: call.steps, expect: clean(expectedOf(kase), L['prose.expect']), actual: clean(actualOf(kase), L['prose.actual']),
    },
  }
}

/** The stub judge output for one frozen JudgeInput. */
export const stubOutput = (input) => ({ cluster: input.cluster, results: input.cases.map(stubResult(input)) })

// The stub synthesizer: one note per class of the judged (llm / guardrail) decisions, in
// contract class order; every text says no agent ran.
const isJudged = (d) => /^(llm|guardrail):/.test(d.decidedBy)
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`

const stubNote = ([cls, entries], i) => ({
  letter: String.fromCharCode(65 + i),
  text: `Materialized test stub (no agent ran): ${plural(entries.length, 'case')} decided ${cls} by the judge.`,
  caseIds: entries.map((d) => d.caseId),
})

/** The stub synth output for the frozen SynthInput. */
export const stubSynthOutput = (input) => {
  const byClass = [...Map.groupBy(input.decisions.filter(isJudged), (d) => d.class)].toSorted(([a], [b]) => CLASS_ORDER[a] - CLASS_ORDER[b])
  const patternNotes = byClass.map(stubNote)
  return { patternNotes, headline: `Materialized test stub: ${plural(input.decisions.length, 'decision')}, ${plural(patternNotes.length, 'pattern note')}; no agent ran.` }
}
