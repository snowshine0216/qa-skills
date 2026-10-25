import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
const root = new URL('../../../../../', import.meta.url)
test.each(['README.md', 'skills/qa-progress/references/daily-reporter.md'])(
  '%s documents an external request file, stable retry identity and feature units', path => {
    const text = readFileSync(new URL(path, root), 'utf8')
    expect(text).toContain('output/qa-progress/daily/requests/<runId>.json')
    expect(text).toContain('--input "output/qa-progress/daily/requests/<runId>.json"')
    expect(text).toContain('context/request.json')
    expect(text).toContain('TC Summary')
    expect(text).toContain('in-progress runs')
    expect(text).toContain('true/false/awaiting')
  },
)

test.each(['README.md', 'skills/qa-progress/references/daily-reporter.md'])(
  '%s distinguishes preservation conflicts from ordinary artifact retries', path => {
    const text = readFileSync(new URL(path, root), 'utf8').replace(/\s+/g, ' ')
    expect(text).toContain('DAILY_CANDIDATE_CONFLICT')
    expect(text).toContain('DAILY_BATCH_RECOVERY_CONFLICT')
    expect(text).toContain('ledger/status.json')
    expect(text).toContain('newer facts and answers')
    expect(text).toContain('current T')
    expect(text).toContain('new runId')
    expect(text).toContain('ordinary non-conflict artifact failures')
    expect(text).toContain('never force the historical snapshot or rewrite facts')
    expect(text).toContain('no automatic retry loop or migration')
  },
)
