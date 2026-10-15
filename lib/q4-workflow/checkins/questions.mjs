export const QUESTION_KEYS = ['progress', 'impact', 'ownerAction', 'decision', 'commitment']
const texts = [
  'Any substantive change? Supply evidence/source and its actual event time.',
  'What customer/release impact or blocker is known?',
  'Who owns the next action, and what is that action?',
  'What decision is needed?',
  'What is the next-update owner, action and evidenced deadline/timezone?'
]
export function prefill(risk) {
  const event = risk.progress.find(item => item.snapshot?.facts.actualAt === risk.aging.origin)
  const facts = risk.concern.snapshot.facts
  return { ...(risk.aging.state === 'known' && event ? { progress: { ...event.snapshot.facts,
    source: event.snapshot.source.sourceId, revisionId: event.resultRevisionId } } : {}),
    ...(facts.impact ? { impact: facts.impact } : {}),
    ...(facts.ownerAction ? { ownerAction: facts.ownerAction } : {}),
    ...(facts.neededDecision ? { decision: facts.neededDecision } : {}),
    ...(facts.impact?.commitment ? { commitment: facts.impact.commitment } : {}) }
}
export function questionsFor(prefilled, answers) {
  return QUESTION_KEYS.filter(key => !Object.hasOwn(prefilled, key) && !Object.hasOwn(answers, key))
    .map(key => ({ key, text: texts[QUESTION_KEYS.indexOf(key)] }))
}
