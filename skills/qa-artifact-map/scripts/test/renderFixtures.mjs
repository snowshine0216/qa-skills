import { mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import ExcelJS from 'exceljs'
import { writeWorkbookAtomic } from '../lib/render.mjs'

export const legendRows = [
  { stageId: 'phase2', name: 'Source-family analysis', description: 'Analyzes sources', agents: 'qa-source-analyzer', artifactCount: 2, rejectedOrHaltedCount: 1 },
  { stageId: 'phase3', name: 'Scenario drafting', description: 'Drafts scenarios', agents: 'qa-scenario-drafter', artifactCount: 1, rejectedOrHaltedCount: 0 },
]

export const mapRows = [
  {
    relPath: 'phase2/source_family.json',
    absPath: '/abs/phase2/source_family.json',
    size: 1234,
    mtimeIso: '2026-01-01T00:00:00.000Z',
    stageId: 'phase2',
    typeLabel: 'Source family analysis',
    agentHint: 'qa-source-analyzer',
    promptRef: 'phase2/source_family.json.prompt.txt',
    status: 'final',
  },
  {
    relPath: 'phase2/halt_missing.md',
    absPath: '/abs/phase2/halt_missing.md',
    size: 42,
    mtimeIso: '2026-01-02T00:00:00.000Z',
    stageId: 'phase2',
    typeLabel: 'Halt marker',
    agentHint: '',
    promptRef: '',
    status: 'halted',
  },
  {
    relPath: 'phase3/qa_plan_r1.md',
    absPath: '/abs/phase3/qa_plan_r1.md',
    size: 500,
    mtimeIso: '2026-01-03T00:00:00.000Z',
    stageId: 'phase3',
    typeLabel: 'Draft (superseded by r2)',
    agentHint: 'qa-scenario-drafter',
    promptRef: '',
    status: 'superseded',
  },
  {
    relPath: 'phase5/review.md.rejected-20260115_093000Z',
    absPath: '/abs/phase5/review.md.rejected-20260115_093000Z',
    size: 900,
    mtimeIso: '2026-01-04T00:00:00.000Z',
    stageId: 'phase5',
    typeLabel: 'Rejected review attempt',
    agentHint: 'qa-reviewer',
    promptRef: '',
    status: 'rejected',
  },
  {
    relPath: 'weird/unmatched.bin',
    absPath: '/abs/weird/unmatched.bin',
    size: 7,
    mtimeIso: '2026-01-05T00:00:00.000Z',
    stageId: 'unclassified',
    typeLabel: "Unclassified — needs a new rule in this target's config",
    agentHint: '',
    promptRef: '',
    status: 'final',
    groundTruthNote: undefined,
  },
]

export const summary = {
  counts: { byStatus: { final: 2, halted: 1, superseded: 1, rejected: 1 } },
  unclassifiedFiles: ['weird/unmatched.bin'],
  narrative: null,
}

export const populatedNarrative = {
  root_cause_by_file: { 'weird/unmatched.bin': 'no rule matches this extension yet' },
  cross_run_observations: ['phase3 drafts are superseded twice as often on retried runs'],
  retry_ceiling_flags: ['phase5 hit the retry ceiling on 2026-01-15'],
}

export async function writeAndReopen(workbook, destPath) {
  await writeWorkbookAtomic(workbook, destPath)
  const reopened = new ExcelJS.Workbook()
  await reopened.xlsx.readFile(destPath)
  return reopened
}
