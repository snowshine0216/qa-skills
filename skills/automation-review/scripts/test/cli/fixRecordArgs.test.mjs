// `run.sh fix-record` argv (SPEC-actions F5): exactly one of --pr (with --plan, optional --ci-build), --status
// proposal-only|failed (with --reason, optional --plan) or --check.
import { describe, expect, it } from 'vitest'
import { FIX_RECORD_USAGE, parseFixRecordArgs } from '../../lib/cli/fixRecordArgs.mjs'

const CASE = 'afternoon:2026-11-19:wdio-jenkins:Menubar:TC85654'
const PR = 'https://github.com/mstr-kiai/web-dossier/pull/567'
const base = ['--run', '/r', '--case', CASE]

describe('parseFixRecordArgs', () => {
  it('the draft PR form', () => {
    expect(parseFixRecordArgs([...base, '--pr', PR, '--plan', '/p/work/fix_plan.json', '--ci-build', 'https://ci/job/J/1/'])).toEqual({
      ok: true, args: { run: '/r', case: CASE, mode: 'pr', pr: PR, plan: '/p/work/fix_plan.json', ciBuild: 'https://ci/job/J/1/', status: null, reason: null },
    })
  })

  it('the attempt-result form and the check form', () => {
    expect(parseFixRecordArgs([...base, '--status', 'proposal-only', '--reason', 'the scan flagged timeout_increased', '--plan', '/p/work/fix_plan.json'])).toMatchObject({
      ok: true, args: { mode: 'status', status: 'proposal-only', reason: 'the scan flagged timeout_increased', plan: '/p/work/fix_plan.json' },
    })
    expect(parseFixRecordArgs([...base, '--status', 'failed', '--reason', 'local run red'])).toMatchObject({ ok: true, args: { mode: 'status', status: 'failed', plan: null } })
    expect(parseFixRecordArgs([...base, '--check'])).toMatchObject({ ok: true, args: { mode: 'check' } })
  })

  it.each([
    [base, ['one of --pr, --status or --check is required']],
    [[...base, '--pr', PR], ['--pr needs --plan <fix_plan.json>']],
    [[...base, '--pr', PR, '--plan', '/p', '--check'], ['only one of --pr, --status or --check']],
    [[...base, '--status', 'draft-pr', '--reason', 'x'], ['--status must be proposal-only or failed']],
    [[...base, '--status', 'failed'], ['--status needs --reason "<words>"']],
    [[...base, '--status', 'failed', '--reason', '  '], ['--status needs --reason "<words>"']],
    [[...base, '--check', '--ci-build', 'https://ci/1'], ['--ci-build goes with --pr only']],
    [['--case', CASE, '--check'], ['--run is required']],
  ])('%j → errors', (argv, errors) => {
    expect(parseFixRecordArgs(argv)).toEqual({ ok: false, errors })
  })

  it('has a usage line', () => {
    expect(FIX_RECORD_USAGE).toMatch(/^run\.sh fix-record --run <run folder> --case <caseId> \(--pr <url> --plan <fix_plan\.json> \[--ci-build <url>\] \| --status proposal-only\|failed --reason "<words>" \[--plan <fix_plan\.json>\] \| --check\)$/)
  })
})
