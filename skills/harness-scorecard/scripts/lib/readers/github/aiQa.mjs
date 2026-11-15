// The ai-qa/v1 PR-body block. Pure adapter: qa-wdio-fix-jobs writes the block (`run.sh pr-body`) and
// owns the one parser; the scorecard maps its result to { status, reason, tcs, approvedChanges, risky }.
// (Candidate for lib/ once a third reader needs it.)
import { parseResultsBlock } from '../../../../../qa-wdio-fix-jobs/scripts/lib/pr/resultsBlock.mjs'

const empty = (status, reason = null) => ({ status, reason, tcs: [], approvedChanges: [], risky: [] })

export const parseAiQaBlock = (body) => {
  const parsed = parseResultsBlock(body)
  if (parsed.state === 'absent') return empty('absent')
  if (parsed.state !== 'valid') return empty('invalid', parsed.reason ?? null)
  return {
    status: 'valid', reason: null,
    tcs: [...new Set(parsed.tcsFixed ?? [])],
    approvedChanges: parsed.assertionChanges ?? [],
    risky: parsed.risky ?? [],
  }
}
