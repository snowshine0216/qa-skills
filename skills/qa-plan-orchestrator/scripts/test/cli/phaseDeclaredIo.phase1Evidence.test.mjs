// Stage 3 step 1 / check 3.2: phase 1 declares the evidence it actually wrote,
// not just the four session summaries.
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { declaredPhaseIo } from '../../lib/cli/phaseDeclaredIo.mjs'

const FEATURE = 'BCIN-8194'
const RUN_DIR = '/runs/BCIN-8194/r1'
const ALL_FAMILIES = ['jira', 'confluence', 'github', 'figma']

const outs = (rows) => rows.filter((row) => row.direction === 'out').map((row) => row.path)
const ins = (rows) => rows.filter((row) => row.direction === 'in').map((row) => row.path)
const ctx = (name) => join(RUN_DIR, 'context', name)
const io = (task) => declaredPhaseIo('phase1', FEATURE, RUN_DIR, task)

describe('phase 1 declares its context evidence, per requested family', () => {
  const task = { requested_source_families: ALL_FAMILIES }

  it('still declares the four session summaries', () => {
    for (const family of ALL_FAMILIES) {
      expect(outs(io(task))).toContain(join(RUN_DIR, `phase1_${family}_output.md`))
    }
  })

  it('declares the jira evidence', () => {
    expect(outs(io(task))).toEqual(expect.arrayContaining([
      ctx(`jira_issue_${FEATURE}.md`), ctx(`jira_related_issues_${FEATURE}.md`),
    ]))
  })

  it('declares the confluence evidence', () => {
    expect(outs(io(task))).toEqual(expect.arrayContaining([
      ctx(`confluence_design_${FEATURE}.md`), ctx(`design_contracts_${FEATURE}.md`),
    ]))
  })

  it('declares the github evidence including the raw-diff index', () => {
    expect(outs(io(task))).toEqual(expect.arrayContaining([
      ctx(`github_diff_${FEATURE}.md`),
      ctx(join(`github_raw_diff_${FEATURE}`, 'index.md')),
      ctx(`github_traceability_${FEATURE}.md`),
      ctx(`evidence_state_${FEATURE}.json`),
    ]))
  })

  it('declares the figma evidence', () => {
    expect(outs(io(task))).toContain(ctx(`figma_metadata_${FEATURE}.md`))
  })

  it('declares the provided local-frame manifest as a required phase-1 input', () => {
    const taskWithLocalFrames = {
      ...task,
      provided_figma_frames_manifest: `context/figma_frames_manifest_${FEATURE}.json`,
    }
    expect(ins(io(taskWithLocalFrames))).toContain(ctx(`figma_frames_manifest_${FEATURE}.json`))
  })

  it('check 3.2 — the phase-1 ledger carries at least 12 declared outputs, not 4', () => {
    expect(outs(io(task)).length).toBeGreaterThanOrEqual(12)
  })

  it('declares every output as required — an evidence artifact is not an optional read', () => {
    const rows = io(task).filter((row) => row.direction === 'out')
    expect(rows.every((row) => row.declared === true)).toBe(true)
  })

  it('declares no path twice', () => {
    const paths = outs(io(task))
    expect(new Set(paths).size).toBe(paths.length)
  })
})

describe('a family that was not requested declares nothing', () => {
  it('declares only jira artifacts for a jira-only run', () => {
    const paths = outs(io({ requested_source_families: ['jira'] }))
    expect(paths).toContain(ctx(`jira_issue_${FEATURE}.md`))
    expect(paths).not.toContain(ctx(`confluence_design_${FEATURE}.md`))
    expect(paths).not.toContain(ctx(`github_diff_${FEATURE}.md`))
    expect(paths).not.toContain(ctx(`figma_metadata_${FEATURE}.md`))
  })

  it('still declares the pre-fan-out key inventory when no family was requested', () => {
    expect(outs(io({}))).toEqual([ctx(`phase1_key_inventory_${FEATURE}.json`)])
  })

  it('ignores an unrecognised family rather than inventing paths for it', () => {
    expect(outs(io({ requested_source_families: ['jira', 'gitlab'] })))
      .toEqual([
        join(RUN_DIR, 'phase1_jira_output.md'),
        join(RUN_DIR, 'phase1_gitlab_output.md'),
        ctx(`phase1_key_inventory_${FEATURE}.json`),
        ctx(`jira_issue_${FEATURE}.md`),
        ctx(`jira_related_issues_${FEATURE}.md`),
      ])
  })
})

describe('supporting artifacts are declared on the condition post-validation enforces', () => {
  it('declares the two supporting artifacts when supporting issues were requested', () => {
    const paths = outs(io({ requested_source_families: ['jira'], supporting_issue_keys: ['BCIN-1'] }))
    expect(paths).toEqual(expect.arrayContaining([
      ctx(`supporting_issue_summary_${FEATURE}.md`),
      ctx(`supporting_issue_relation_map_${FEATURE}.md`),
    ]))
  })

  it('declares neither when no supporting issue was requested', () => {
    const paths = outs(io({ requested_source_families: ['jira'] }))
    expect(paths).not.toContain(ctx(`supporting_issue_summary_${FEATURE}.md`))
  })
})

describe('purity and safety', () => {
  it('is deterministic', () => {
    const task = { requested_source_families: ALL_FAMILIES }
    expect(JSON.stringify(io(task))).toBe(JSON.stringify(io(task)))
  })

  it('does not mutate the task', () => {
    const task = { requested_source_families: ALL_FAMILIES, supporting_issue_keys: ['BCIN-1'] }
    const before = JSON.stringify(task)
    io(task)
    expect(JSON.stringify(task)).toBe(before)
  })

  it('survives an absent task', () => {
    expect(() => declaredPhaseIo('phase1', FEATURE, RUN_DIR, undefined)).not.toThrow()
  })

  it('leaves the other phases' + ' outputs untouched', () => {
    const task = { requested_source_families: ALL_FAMILIES }
    expect(outs(declaredPhaseIo('phase3', FEATURE, RUN_DIR, task)))
      .toEqual([
        join(RUN_DIR, 'phase3_output.md'),
        join(RUN_DIR, 'context', `coverage_ledger_${FEATURE}.md`),
        join(RUN_DIR, 'context', `coverage_ledger_${FEATURE}.json`),
      ])
    expect(outs(declaredPhaseIo('phase2_5', FEATURE, RUN_DIR, task)))
      .toEqual([join(RUN_DIR, 'coverage_spine.json')])
  })
})
