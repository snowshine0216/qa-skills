import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { attachLiveSourceProjects } from '../../../deploy/refresh-hour.mjs'
import { LIVE_SOURCE_PROJECTS } from '../../lib/source-scope.mjs'

const deployDir = join(dirname(fileURLToPath(import.meta.url)), '../../../deploy')
const source = readFileSync(join(deployDir, 'refresh-hour.mjs'), 'utf8')

describe('refresh-hour live six ingest', () => {
  it('ingests LIVE_SOURCE_PROJECTS instead of the sealed five', () => {
    expect(source).toContain('LIVE_SOURCE_PROJECTS')
    expect(source).toContain('projects: [...LIVE_SOURCE_PROJECTS]')
    expect(source).not.toContain('projects: [...EXACT_SOURCE_PROJECTS]')
  })

  it('injects the approved live roster into createDefaultIngest', () => {
    expect(source).toContain('rosterPolicy')
    expect(source).toContain('approveLiveEligibleRoster')
    expect(source).not.toContain('projects: [...EXACT_SOURCE_PROJECTS]')
  })

  it('marks hour inTriage from eligibility or escalation so summary cards count live rows', () => {
    expect(source).toContain(
      'inTriage: ingested.eligible === true || ingested.membership?.escalated === true',
    )
    expect(source).not.toContain('inTriage: ingested.membership?.inTriage === true')
  })

  it('imports skill modules relative to this worktree', () => {
    expect(source).toMatch(/from ['"]\.\.\/scripts\//)
    expect(source).toMatch(/from ['"]\.\.\/config\//)
    expect(source).not.toContain(
      '/Users/xuyin/Documents/Repository/qa-skills/skills/customer-defect-triage',
    )
  })

  it('reuses the latest hour when mid-hour ingest leaves captured empty', () => {
    expect(source).toContain('resolveHourProjection')
    expect(source).toContain('reused')
  })

  it('carries summaryArchive from the latest hour instead of a pinned run', () => {
    expect(source).toContain('readLatestSummaryArchive')
    expect(source).toContain("join(OUTPUT_DIR, 'runtime/hours')")
    expect(source).not.toContain('run-2026-08-15T15')
    expect(source).not.toContain('PRIOR_PROJECTION')
  })

  it('stamps git HEAD from this file\'s repo, not the primary checkout path', () => {
    expect(source).toMatch(/import\.meta\.url/)
    expect(source).not.toMatch(
      /const WORKTREE = ['"]\/Users\/xuyin\/Documents\/Repository\/qa-skills['"]/,
    )
    expect(source).toContain(
      "const OUTPUT_DIR = '/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage'",
    )
  })

  it('stamps sourceProjects as the live six without mutating the input', () => {
    const input = { runId: 'run-1', rows: [] }
    const stamped = attachLiveSourceProjects(input)
    expect(stamped.sourceProjects).toEqual([...LIVE_SOURCE_PROJECTS])
    expect(stamped.sourceProjects).toContain('BCSA')
    expect(stamped.sourceProjects).toHaveLength(6)
    expect(stamped).not.toBe(input)
    expect(stamped.sourceProjects).not.toBe(LIVE_SOURCE_PROJECTS)
    expect(input.sourceProjects).toBeUndefined()
    expect(input).toEqual({ runId: 'run-1', rows: [] })
    expect(stamped.runId).toBe('run-1')
    expect(stamped.rows).toBe(input.rows)
  })
})
