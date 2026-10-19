import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'

// T11-02: the fix workflow scans every candidate before its rerun batch.
const localGreen = () => readFileSync('skills/qa-wdio-fix-jobs/SKILL.md', 'utf8')
  .match(/## 5\. Local green([\s\S]*?)## 6\. CI green/)?.[1] ?? ''

test('T11-02 step 5 scans the candidate and records safety-scan before the three reruns', () => {
  const step = localGreen()
  const scan = step.indexOf('run.sh scan --worktree')
  expect(scan).toBeGreaterThan(-1)
  expect(step).toMatch(/safety-scan/)
  expect(scan).toBeLessThan(step.search(/three times/i))
})
