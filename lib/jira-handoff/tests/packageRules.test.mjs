import { describe, expect, it } from 'vitest'
import { PLAN_EXCLUDES, RUN_EXCLUDES, isPackaged, secretFindings } from '../packageRules.mjs'

describe('isPackaged', () => {
  it('drops session bookkeeping so a stamp does not change the package', () => {
    expect(isPackaged('receipts/session-claude-1.json', PLAN_EXCLUDES)).toBe(false)
    expect(isPackaged('trace.jsonl', PLAN_EXCLUDES)).toBe(false)
    expect(isPackaged('jira/old.zip', PLAN_EXCLUDES)).toBe(false)
    expect(isPackaged('test-plan.md', PLAN_EXCLUDES)).toBe(true)
    expect(isPackaged('model/coverage.md', PLAN_EXCLUDES)).toBe(true)
  })
  it('drops dotfiles, .env files and node_modules at any depth', () => {
    for (const rel of ['.DS_Store', 'cases/.DS_Store', '.env', 'work/g2/ids.env', '.playwright-cli/x.log', 'harness/node_modules/a/b.js']) {
      expect(isPackaged(rel, RUN_EXCLUDES)).toBe(false)
    }
  })
  it('drops raw network captures from a run', () => {
    expect(isPackaged('capture/requests.jsonl', RUN_EXCLUDES)).toBe(false)
    expect(isPackaged('lanes/g1/capture/requests.jsonl', RUN_EXCLUDES)).toBe(false)
    expect(isPackaged('evidence/TC-01.png', RUN_EXCLUDES)).toBe(true)
    expect(isPackaged('audit/cases/TC-01.md', RUN_EXCLUDES)).toBe(true)
  })
})

describe('secretFindings', () => {
  it('finds auth headers and bearer tokens in text', () => {
    expect(secretFindings('a.jsonl', '{"x-mstr-authtoken":"5kd8s0aa1b2c"}')).toContain('x-mstr-authtoken')
    expect(secretFindings('a.log', 'X-MSTR-AuthToken: 5kd8s0aa1b2c')).toContain('x-mstr-authtoken')
    expect(secretFindings('a.log', 'Authorization: Basic Zm9v')).toContain('authorization header')
    expect(secretFindings('a.md', 'curl -H "Bearer eyJhbGciOiJIUzI1NiJ9.abcdefgh"')).toContain('bearer token')
    expect(secretFindings('a.txt', 'Cookie: JSESSIONID=1234')).toContain('cookie header')
  })
  it('finds populated credential keys in JSON and JSON lines', () => {
    expect(secretFindings('a.json', '{"user":"u","password":"p"}')).toContain('credential key')
    expect(secretFindings('a.jsonl', '{"token":"t"}\n')).toContain('credential key')
  })
  it('is empty for ordinary QA prose and env-var names', () => {
    expect(secretFindings('a.md', 'User: `QA_LANE_1` (env var; author). The login token expired as designed.')).toEqual([])
    expect(secretFindings('a.json', '{"account":"QA_LANE_1_USER"}')).toEqual([])
    expect(secretFindings('a.md', 'Preserve the request `iSession`/`x-mstr-authtoken` normalization.')).toEqual([])
  })
  it('skips files that are not text', () => {
    expect(secretFindings('shot.png', 'Authorization: x')).toEqual([])
  })
})
