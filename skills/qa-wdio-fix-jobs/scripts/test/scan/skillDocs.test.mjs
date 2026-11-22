import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { expect, test } from 'vitest'

// T11-02: the fix workflow scans every candidate before its rerun batch.
const skillDoc = fileURLToPath(new URL('../../../SKILL.md', import.meta.url))
const localGreen = () => readFileSync(skillDoc, 'utf8')
  .match(/## 5\. Local green([\s\S]*?)## 6\. CI green/)?.[1] ?? ''

test('T11-02 step 5 scans the candidate and shows its flags before the three reruns', () => {
  const step = localGreen()
  const scan = step.indexOf('run.sh scan --worktree')
  expect(scan).toBeGreaterThan(-1)
  expect(step).toMatch(/`safetyScan` flags/)
  expect(scan).toBeLessThan(step.search(/three times/i))
})

test('T11-02 step 5 documents the timeout false positive and the forms the scanner misses', () => {
  const step = localGreen()
  expect(step).toMatch(/newly added `waitFor\*\(\.\.\.\)` call does not flag/i)
  expect(step).toMatch(/existing wait[^.]*timeout_increased/i)
  expect(step).toMatch(/up to 30 s/)
  expect(step).toMatch(/deleted in one hunk and re-added in another/)
  expect(step).toMatch(/1e4/)
  expect(step).toMatch(/this\.timeout/)
  expect(step).toMatch(/untracked/i)
})

test('T11b the direct flow passes --run-dir to scan and records the opened PR with record-pr', () => {
  expect(localGreen()).toMatch(/run\.sh scan --worktree [^\n]*--run-dir <run-dir>/)
  const step = readFileSync(skillDoc, 'utf8').match(/## 7\. Pull request([\s\S]*?)## Approved-draft mode/)?.[1] ?? ''
  expect(step.indexOf('gh pr create')).toBeGreaterThan(-1)
  expect(step.indexOf('run.sh record-pr --run-dir <run-dir> --url')).toBeGreaterThan(step.indexOf('gh pr create'))
})

test('T11b record-pr says which run dirs it refuses (recordPrCommand.mjs PLACE)', () => {
  const step = readFileSync(skillDoc, 'utf8').match(/## 7\. Pull request([\s\S]*?)## Approved-draft mode/)?.[1] ?? ''
  expect(step).toMatch(/refuses a run dir outside `output\/qa-wdio-fix-jobs\/` or an automation-review `handoff\/fix\/<slug>\/` folder/)
})

test('T11-02 step 5 names the accepted false positives and what the rules do not cover', () => {
  const step = localGreen()
  expect(step).toMatch(/JSDoc/)
  expect(step).toMatch(/SKIP_VERSION_RETRIEVAL/)
  expect(step).toMatch(/gitignored files are not scanned/i)
  expect(step).toMatch(/\.spec\.\*/)
})
