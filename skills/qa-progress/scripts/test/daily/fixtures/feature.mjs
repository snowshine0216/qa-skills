import { readFileSync } from 'node:fs'
import { tempTree, writeRun, snapshot } from '../../../../../../lib/qa-plans/run-reader/tests/fixtures.mjs'
export { tempTree, writeRun, snapshot }
export const NOW = '2026-10-25T10:00:00.500Z'
export const START = '2026-10-24T10:00:00.500Z'
export const CANDIDATES = [['real', 'synthetic reproduced defect', 'SYN-9'], ['false-alarm', 'env: synthetic fixture outage'],
  ['', ''], ['needs-info', 'synthetic reproduction pending']]
export function featureRun(root, options = {}) {
  return writeRun(root, { name: 'known-summary', start: START, state: '**paused: synthetic environment wait**',
    candidates: CANDIDATES, ...options })
}
export function invalidSummary(root, variant) {
  const path = featureRun(root, { name: `invalid-${variant}`, start: '2026-10-25T09:00:00.000Z' })
  const text = readFileSync(path, 'utf8')
  const transforms = {
    missing: body => body.replace(/^\| \*\*All\*\*[^\n]*\n/m, ''),
    malformed: body => body.replace('| **All** | 9 |', '| **All** | unknown |'),
    inconsistent: body => body.replace('| **All** | 9 | 2 | 1 | 1 | 13 |', '| **All** | 9 | 2 | 1 | 1 | 12 |'),
    duplicate: body => body.replace(/^(\| \*\*All\*\*[^\n]*)/m, '$1\n$1'),
  }
  return writeRun(root, { name: `invalid-${variant}`, text: transforms[variant](text) })
}
