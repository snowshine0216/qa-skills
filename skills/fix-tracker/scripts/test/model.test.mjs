// skills/fix-tracker/scripts/test/model.test.mjs
import { describe, it, expect } from 'vitest'
import { classifyFix, COLUMNS, STALL } from '../lib/model.mjs'

const T = { stallHours: 24, autoStallHours: 6 }
const NOW = '2026-07-01T12:00:00Z'
const hoursAgo = (h) => new Date(Date.parse(NOW) - h * 3600_000).toISOString()

// hop kinds: root(human) -> report-editor(human) -> web-dossier(automated)
const hop = (repo, kind, merged, merged_at = null) => ({ repo, kind, merged, merged_at })

describe('classifyFix column', () => {
  it('source_fixed: root merged, report-editor human bump not merged, within threshold', () => {
    const fix = {
      hops: [hop('react-object-browser', 'human', true, hoursAgo(2)),
             hop('react-report-editor', 'human', false)],
      terminal: { war: null, image: null, seen: false, since: null },
    }
    const r = classifyFix(fix, NOW, T)
    expect(r.column).toBe(COLUMNS.SOURCE_FIXED)
    expect(r.stall_reason).toBeNull()
    expect(r.waiting_on).toBe('react-report-editor')
  })

  it('propagating: report-editor merged, web-dossier auto-bump not seen, within auto threshold', () => {
    const fix = {
      hops: [hop('react-object-browser', 'human', true, hoursAgo(5)),
             hop('react-report-editor', 'human', true, hoursAgo(2)),
             hop('web-dossier', 'automated', false)],
      terminal: { war: null, image: null, seen: false, since: null },
    }
    const r = classifyFix(fix, NOW, T)
    expect(r.column).toBe(COLUMNS.PROPAGATING)
    expect(r.waiting_on).toBe('web-dossier')
  })

  it('building: web-dossier bumped, no terminal build result yet', () => {
    const fix = {
      hops: [hop('react-object-browser', 'human', true, hoursAgo(9)),
             hop('react-report-editor', 'human', true, hoursAgo(8)),
             hop('web-dossier', 'automated', true, hoursAgo(1))],
      terminal: { war: null, image: null, seen: true, since: hoursAgo(1) },
    }
    expect(classifyFix(fix, NOW, T).column).toBe(COLUMNS.BUILDING)
  })

  it('built: all hops merged and both jobs SUCCESS', () => {
    const fix = {
      hops: [hop('react-object-browser', 'human', true, hoursAgo(9)),
             hop('react-report-editor', 'human', true, hoursAgo(8)),
             hop('web-dossier', 'automated', true, hoursAgo(2))],
      terminal: { war: { result: 'SUCCESS' }, image: { result: 'SUCCESS' }, seen: true, since: hoursAgo(2) },
    }
    const r = classifyFix(fix, NOW, T)
    expect(r.column).toBe(COLUMNS.BUILT)
    expect(r.waiting_on).toBeNull()
  })
})

describe('classifyFix stalled', () => {
  it('needs-push: root merged, human bump unmerged past stallHours', () => {
    const fix = {
      hops: [hop('react-object-browser', 'human', true, hoursAgo(30)),
             hop('react-report-editor', 'human', false)],
      terminal: { war: null, image: null, seen: false, since: null },
    }
    const r = classifyFix(fix, NOW, T)
    expect(r.column).toBe(COLUMNS.STALLED)
    expect(r.stall_reason).toBe(STALL.NEEDS_PUSH)
    expect(r.waiting_on).toBe('react-report-editor')
  })

  it('broken: report-editor merged but web-dossier auto-bump not seen past autoStallHours', () => {
    const fix = {
      hops: [hop('react-object-browser', 'human', true, hoursAgo(10)),
             hop('react-report-editor', 'human', true, hoursAgo(8)),
             hop('web-dossier', 'automated', false)],
      terminal: { war: null, image: null, seen: false, since: null },
    }
    const r = classifyFix(fix, NOW, T)
    expect(r.column).toBe(COLUMNS.STALLED)
    expect(r.stall_reason).toBe(STALL.BROKEN)
  })

  it('broken: matched terminal build FAILURE', () => {
    const fix = {
      hops: [hop('react-object-browser', 'human', true, hoursAgo(10)),
             hop('react-report-editor', 'human', true, hoursAgo(9)),
             hop('web-dossier', 'automated', true, hoursAgo(2))],
      terminal: { war: { result: 'FAILURE' }, image: null, seen: true, since: hoursAgo(2) },
    }
    const r = classifyFix(fix, NOW, T)
    expect(r.column).toBe(COLUMNS.STALLED)
    expect(r.stall_reason).toBe(STALL.BROKEN)
  })

  // B6 regression (spec §5.4 / §6.1): web-dossier bumped (seen:true) but war/image
  // are both still null — either the commit is outside the Jenkins build-correlation
  // window, or Jenkins never picked it up. Within autoStallHours this is normal
  // in-flight "Building"; PAST autoStallHours it must escalate to stalled/broken
  // instead of showing "Building" forever (never silently "done").
  it('broken: web-dossier bumped, no war/image result at all, since past autoStallHours', () => {
    const fix = {
      hops: [hop('react-object-browser', 'human', true, hoursAgo(20)),
             hop('react-report-editor', 'human', true, hoursAgo(15)),
             hop('web-dossier', 'automated', true, hoursAgo(10))],
      terminal: { war: null, image: null, seen: true, since: hoursAgo(10) },
    }
    const r = classifyFix(fix, NOW, T)
    expect(r.column).toBe(COLUMNS.STALLED)
    expect(r.stall_reason).toBe(STALL.BROKEN)
    expect(r.waiting_on).toBe('web-dossier')
  })

  it('building (not stalled): web-dossier bumped, no war/image result, still within autoStallHours', () => {
    const fix = {
      hops: [hop('react-object-browser', 'human', true, hoursAgo(9)),
             hop('react-report-editor', 'human', true, hoursAgo(8)),
             hop('web-dossier', 'automated', true, hoursAgo(1))],
      terminal: { war: null, image: null, seen: true, since: hoursAgo(1) },
    }
    const r = classifyFix(fix, NOW, T)
    expect(r.column).toBe(COLUMNS.BUILDING)
    expect(r.stall_reason).toBeNull()
  })

  // B6 asymmetric-stall regression: the two terminal jobs correlate independently
  // (war + x86 image are separate Jenkins jobs, batch-window correlation). One can
  // land SUCCESS while the other never shows up. Past autoStallHours that half-built
  // state must escalate to broken, not sit in "Building" forever.
  it('broken: war SUCCESS but image never correlates, since past autoStallHours', () => {
    const fix = {
      hops: [hop('react-object-browser', 'human', true, hoursAgo(20)),
             hop('react-report-editor', 'human', true, hoursAgo(15)),
             hop('web-dossier', 'automated', true, hoursAgo(10))],
      terminal: { war: { result: 'SUCCESS' }, image: null, seen: true, since: hoursAgo(10) },
    }
    const r = classifyFix(fix, NOW, T)
    expect(r.column).toBe(COLUMNS.STALLED)
    expect(r.stall_reason).toBe(STALL.BROKEN)
    expect(r.waiting_on).toBe('web-dossier')
  })

  it('building (not stalled): war SUCCESS, image not yet correlated, within autoStallHours', () => {
    const fix = {
      hops: [hop('react-object-browser', 'human', true, hoursAgo(9)),
             hop('react-report-editor', 'human', true, hoursAgo(8)),
             hop('web-dossier', 'automated', true, hoursAgo(1))],
      terminal: { war: { result: 'SUCCESS' }, image: null, seen: true, since: hoursAgo(1) },
    }
    const r = classifyFix(fix, NOW, T)
    expect(r.column).toBe(COLUMNS.BUILDING)
    expect(r.stall_reason).toBeNull()
  })
})
