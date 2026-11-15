import { describe, expect, it } from 'vitest'
import { parseHandoffMatrix, parseImplementSummary, parseOwnerSummary, parsePushSummary } from '../../../lib/readers/grok/fixProgress.mjs'

// Real 2026-10-30 handoff pack matrix (status cells trimmed).
const handoff = `### Pack matrix at stop

| Item | Status at stop |
|------|----------------|
| **A1** BCIN-9016_03/_06/_07 AE | Implemented; tip re-run @8ef63b6c9e8: \`_06\` 3/3 PASS, \`_07\` 3/3 PASS, **\`_03\` 2/3** (a1 red) — not full green |
| **A2** TC85654 Format Panel curtain | **Done** 3/3 (~517c7caa846) |
| **A3** TC85824_3 Revenue/PageBy | Implemented; tip **0/3 RED** @8ef63b6c9e8 — stop hit mid-harden |
| **A4** TC97485_10 | Implemented; tip **3/3 PASS** |
| **A5** TC97485_03 | Implemented; tip **0/3 RED** |
| **B6** BCIN-9416_04 tip re-run | **Done** 3/3 green (no code) |
| **TC85322** S1+S2 | **Done** 3/3 @4ff838f7c9a |
| **C7** 6468_03/04/05 + 7306_10 | PRODUCT → filed BCIN-10526 (not script) |
| **BCIN-9416_12/_13** | **HOLD** — do not fold |
`

const implement = `# IMPLEMENT_SUMMARY — LibraryHome_FolderLevelSharing #29 login harden — 2026-10-27

## Result
Login harden implemented and committed locally. **Push/PR not done — waiting for separate owner OK.**

## Worktree / branch
| Field | Value |
| --- | --- |
| Branch | \`fix/LibraryHome_FolderLevelSharing-29-sharefolderurl-login-harden\` |

## Gates
| Gate | Result |
| --- | --- |
| \`approval.approved\` + digests | true (Review Bot relay of owner own-words 2026-10-27) |
| safety-scan vs origin/m2021 | ok; flags: \`wait_or_sleep_added\` (review aid) |
| Local WDIO 3/3 BCDA-10101_3 / _4 | all 👉✅, retries 0, visibleFailures 0 |
`

const push = `# PUSH_SUMMARY — Snapshot TC99182_06 + TC99187_06 — 2026-10-28

- Branch \`fix/QAC-569-snapshot-20261028\` pushed.
- PR: https://github.com/mstr-kiai/web-dossier/pull/25290 (no merge)
`

describe('parseHandoffMatrix (real 2026-10-30 pack matrix)', () => {
  const out = parseHandoffMatrix(handoff)
  const byTc = Object.fromEntries(out.items.map((i) => [i.tc, i]))

  it('reads per-TC reruns inside one item', () => {
    expect(byTc['BCIN-9016_06']).toMatchObject({ localReruns: '3/3', step: 'local-green' })
    expect(byTc['BCIN-9016_07']).toMatchObject({ localReruns: '3/3', step: 'local-green' })
    expect(byTc['BCIN-9016_03']).toMatchObject({ localReruns: '2/3', step: 'implemented' })
  })

  it('reads item-level reruns and Done', () => {
    expect(byTc.TC85654).toMatchObject({ localReruns: '3/3', step: 'local-green' })
    expect(byTc.TC85824_3).toMatchObject({ localReruns: '0/3', step: 'implemented' })
    expect(byTc.TC97485_10).toMatchObject({ localReruns: '3/3' })
    expect(byTc.TC97485_03).toMatchObject({ localReruns: '0/3' })
    expect(byTc['BCIN-9416_04']).toMatchObject({ localReruns: '3/3' })
    expect(byTc.TC85322).toMatchObject({ localReruns: '3/3' })
  })

  it('HOLD items are open, with unknown reruns', () => {
    expect(byTc['BCIN-9416_12']).toMatchObject({ status: 'hold', localReruns: null })
    expect(byTc['BCIN-9416_13']).toMatchObject({ status: 'hold' })
  })

  it('a PRODUCT item without full TC ids is quarantined, not guessed', () => {
    expect(out.quarantine).toEqual([expect.objectContaining({ reason: 'NO_TC_ID', bounced: true })])
  })
})

describe('parseImplementSummary', () => {
  it('reads job, date, branch, approval, safety flags, reruns and TCs; push not done', () => {
    expect(parseImplementSummary(implement)).toEqual({
      job: 'LibraryHome_FolderLevelSharing',
      date: '2026-10-27',
      branch: 'fix/LibraryHome_FolderLevelSharing-29-sharefolderurl-login-harden',
      approved: true,
      safetyFlags: ['wait_or_sleep_added'],
      localReruns: '3/3',
      pushed: false,
      tcs: ['BCDA-10101_3', 'BCDA-10101_4'],
    })
  })
  it('unknown facts are null, never false', () => {
    expect(parseImplementSummary('# IMPLEMENT_SUMMARY — X — 2026-10-27\n')).toMatchObject({ approved: null, localReruns: null, pushed: null, safetyFlags: [] })
  })
})

describe('parseOwnerSummary', () => {
  it('reads the TCs from the title and the approval gate', () => {
    const text = '# OWNER_SUMMARY — Snapshot TC99182_06 + TC99187_06 — 2026-10-27\n\n**Gate:** plan halt — `approval.approved=false`. No implement.\n'
    expect(parseOwnerSummary(text)).toEqual({ tcs: ['TC99182_06', 'TC99187_06'], approved: false, date: '2026-10-27' })
  })
  it('approval unknown is null', () => {
    expect(parseOwnerSummary('# OWNER_SUMMARY — TC1234 — 2026-10-27\n').approved).toBeNull()
  })
  it('plan-only shape (real 2026-10-29): TCs from the failedTcs row and the per-case headings', () => {
    const text = [
      '# OWNER_SUMMARY — WDIO_TimeoutNotification #57 (plan-only)', '',
      '**Ask owner before any implement / push / PR.**', '',
      '| Field | Value |', '| --- | --- |', '| Job / build | WDIO_TimeoutNotification #57 FAILURE |', '| failedTcs | TC92969_04, TC95498 |', '',
      '## Per-case asks', '', '### TC92969_04 — Timeout Notification on report Page', '- **Class:** SCRIPT', '',
      '### TC95498 — Timeout Notification should not conflict with mojo error', '- **Class:** SCRIPT',
    ].join('\n')
    expect(parseOwnerSummary(text)).toEqual({ tcs: ['TC92969_04', 'TC95498'], approved: null, date: null })
  })
  it('pack shape (real 2026-10-28): TCs from the Case table and the section headings, not from prose', () => {
    const text = [
      '# Afternoon 2026-10-28 hand SCRIPT → Fix plans (plan only)', '', 'Hand mentions TC11111 in passing.', '',
      '| # | Case | Status | Ask |', '| --- | --- | --- | --- |',
      '| 1 | Snapshot TC99187_06 | **Covered** by merged PR #25306 | Confirm |',
      '| 4 | FolderLevelSharing BCDA-10101_3,_5 | **Covered** | Confirm |', '',
      '## 2) LibraryHomePage TC83617 — plan halt',
    ].join('\n')
    expect(parseOwnerSummary(text).tcs).toEqual(['TC99187_06', 'BCDA-10101_3', 'BCDA-10101_5', 'TC83617'])
  })
  it('a summary naming no TC anywhere still has no TCs (quarantined as NO_TC_ID by assemble)', () => {
    expect(parseOwnerSummary('# OWNER_SUMMARY — pack notes\n\nNothing to ask.\n').tcs).toEqual([])
  })
})

describe('parsePushSummary', () => {
  it('reads PR number, branch, date and TCs', () => {
    expect(parsePushSummary(push)).toEqual({ pr: 25290, branch: 'fix/QAC-569-snapshot-20261028', date: '2026-10-28', tcs: ['TC99182_06', 'TC99187_06'] })
  })
})

// Free-form titles seen on real Fix Bot summaries (2026-11-15): lower-case "implement summary",
// a trailing time zone, the TC before or after "summary", or TCs only in a TC table.
describe('free-form summary titles', () => {
  it.each([
    ['# Cancel TC99428_01/_06 implement summary — 2026-10-28 (Asia/Shanghai)\n', ['TC99428_01', 'TC99428_06'], '2026-10-28'],
    ['# BCIN-9016_06/_07 implement summary — 2026-10-28 (Asia/Shanghai)\n', ['BCIN-9016_06', 'BCIN-9016_07'], '2026-10-28'],
    ['# TC81200_1 IMPLEMENT summary (A1) — 2026-10-28 Asia/Shanghai\n', ['TC81200_1'], '2026-10-28'],
    ['# Implement summary — Sort A1 + Threshold — 2026-10-27\n\n| TC | 3/3 |\n|---|---|\n| TC85322 | ✅ |\n', ['TC85322'], '2026-10-27'],
  ])('implement: %s', (text, tcs, date) => {
    expect(parseImplementSummary(text)).toMatchObject({ tcs, date })
  })

  it('push: the TC between "summary" and the date', () => {
    expect(parsePushSummary('# Sort-only push summary — TC85322 — 2026-10-27\n')).toMatchObject({ tcs: ['TC85322'], date: '2026-10-27' })
  })
})
