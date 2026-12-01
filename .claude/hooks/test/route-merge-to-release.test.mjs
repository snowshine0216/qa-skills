import { describe, it, expect } from 'vitest'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { mergedPr, decide } from '../route-merge-to-release.mjs'
import { NODE_TIMEOUT_MS } from '../../../test-support/childTimeouts.mjs'

const HOOK = fileURLToPath(new URL('../route-merge-to-release.mjs', import.meta.url))
const runHook = (payload, env = {}) =>
  spawnSync(process.execPath, [HOOK], {
    input: typeof payload === 'string' ? payload : JSON.stringify(payload),
    encoding: 'utf8', timeout: NODE_TIMEOUT_MS, env: { ...process.env, ...env },
  })
const bash = (command) => ({ tool_name: 'Bash', tool_input: { command } })

describe('mergedPr', () => {
  it.each([
    ['gh pr merge 1321 --merge', '1321'],
    ['cd x && gh pr merge 77 --squash --delete-branch', '77'],
    ['/opt/homebrew/bin/gh pr merge 5', '5'],
    ['gh pr merge --merge 1322', '1322'],
  ])('%s → %s', (cmd, pr) => expect(mergedPr(cmd)).toBe(pr))

  it.each([
    'gh pr view 1321',
    'gh pr list',
    'echo "gh pr merge 1"',
    'qa-skills merge 1321',
    'git merge origin/main',
    "cat > doc.md <<'EOF'\nmerged on GitHub; gh pr merge --merge runs here\nEOF",
    "python3 - <<'EOF'\nprint('gh pr merge 5')\nEOF",
    'grep -n "gh pr merge" file',
  ])('%s → null', (cmd) => expect(mergedPr(cmd)).toBeNull())

  it('a gh pr merge with no number is still caught (returns "")', () => {
    expect(mergedPr('gh pr merge --merge')).toBe('')
  })
})

describe('decide', () => {
  it('denies gh pr merge and names qa-skills merge with the PR', () => {
    const d = decide(bash('gh pr merge 1400 --merge'))
    expect(d.deny).toBe(true)
    expect(d.reason).toContain('qa-skills merge 1400')
  })
  it('allows a merge the command itself opts out with QA_SKILLS_ALLOW_RAW_MERGE=1', () => {
    expect(decide(bash('QA_SKILLS_ALLOW_RAW_MERGE=1 gh pr merge 9 --merge')).deny).toBe(false)
  })
  it('allows everything else', () => {
    expect(decide(bash('gh pr view 1400')).deny).toBe(false)
    expect(decide({ tool_name: 'Edit', tool_input: { file_path: 'x' } }).deny).toBe(false)
  })
})

describe('hook process', () => {
  it('exits 2 with the reason on stderr for gh pr merge', () => {
    const r = runHook(bash('gh pr merge 1400 --merge'))
    expect(r.status).toBe(2)
    expect(r.stderr).toContain('qa-skills merge 1400')
  })
  it('exits 0 for other commands and for bad input', () => {
    expect(runHook(bash('ls')).status).toBe(0)
    expect(runHook('not json').status).toBe(0)
  }, 50000)
  it('QA_SKILLS_ALLOW_RAW_MERGE=1 lets a raw merge through (qa-skills merge itself uses it)', () => {
    expect(runHook(bash('gh pr merge 1 --merge'), { QA_SKILLS_ALLOW_RAW_MERGE: '1' }).status).toBe(0)
  })
})
