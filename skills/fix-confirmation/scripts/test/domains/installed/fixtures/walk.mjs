import { fcChain } from './fc-chain.mjs'

const [installed, outside, state] = process.argv.slice(2)
const result = fcChain({ installed, outside, state })
process.stdout.write(JSON.stringify({ status: 'fix-confirmation-walk-complete',
  workId: result.first.workId, attemptCount: result.resumed.attemptCount,
  verdict: result.current.verdict, review: result.current.review.state }) + '\n')
