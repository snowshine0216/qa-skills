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
