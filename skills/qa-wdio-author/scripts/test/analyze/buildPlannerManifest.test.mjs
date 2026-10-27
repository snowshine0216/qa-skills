import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { dirname, isAbsolute, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { dispatchOf } from '../../../../../lib/dispatchEnvelope.mjs'
import { dispatchReceiptPath } from '../../../../../lib/run-trace/agentRegistry.mjs'
import {
  PLANNER_SPAWN_MANIFEST,
  buildPlannerManifest,
  plannerManifestPath,
  plannerPromptSidecarPath,
} from '../../lib/analyze/buildPlannerManifest.mjs'
import { fillPlannerTask } from '../../lib/analyze/fillPlannerTask.mjs'
import {
  automationRequirementsPath,
  contractDraftPath,
  e2eSuggestionsExtractPath,
  historyContractPath,
  historyPlanPath,
  planFeedbackMarkdownPath,
  sourceInventoryPath,
} from '../../lib/contract/paths.mjs'
import { CONTRACT_SCHEMA_VERSION_V2 } from '../../lib/contract/schema.mjs'
import { reuseEvidencePath } from '../../../../../lib/wdio/reuse/readReuseEvidence.mjs'

const SKILL_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const CHECKOUT = join(
  dirname(fileURLToPath(import.meta.url)),
  'fixtures',
  'sql-view-checkout',
)
const LIVE_WEB_DOSSIER = '/Users/xuyin/Documents/Repository/web-dossier'
const REQUIRED_OUTPUT_RE = /^\d+\.\s+`([^`]+)`\s+—/gm

function requiredOutputPaths(taskText) {
  return [...String(taskText).matchAll(REQUIRED_OUTPUT_RE)].map((match) => match[1])
}

describe('buildPlannerManifest', () => {
  const runDir = '/tmp/qa-wdio-analyze-run'
  const outputFile = contractDraftPath(runDir)
  const inventoryPath = sourceInventoryPath(runDir)
  const extractPath = e2eSuggestionsExtractPath(runDir)
  const reusePath = reuseEvidencePath(runDir)
  const taskText = fillPlannerTask({
    feature: 'FEAT-SYN',
    requestText: 'add a folder-filter suite',
    requestKind: 'prose',
    requestValue: 'add a folder-filter suite',
    qaPlanPath: '/tmp/qa_plan_final.md',
    extractPath,
    checkoutRoot: CHECKOUT,
    inventoryPath,
    reuseEvidencePath: reusePath,
    draftPath: outputFile,
    requirementsPath: automationRequirementsPath(runDir),
  })

  it('asks qa-wdio-planner with draft output, receipt, and required paths', () => {
    const input = Object.freeze({ runDir, taskText, outputFile })
    const manifest = buildPlannerManifest(input)
    expect(input).toEqual({ runDir, taskText, outputFile })
    expect(plannerManifestPath(runDir)).toBe(join(runDir, PLANNER_SPAWN_MANIFEST))
    expect(plannerPromptSidecarPath(outputFile)).toBe(`${outputFile}.prompt.txt`)

    const envelope = dispatchOf(manifest.requests[0])
    expect(envelope.agentName).toBe('qa-wdio-planner')
    expect(envelope.args.label).toBe('analyze-wdio-r1')
    expect(envelope.args.output_file).toBe(outputFile)
    expect(isAbsolute(envelope.args.output_file)).toBe(true)
    expect(envelope.args.dispatch_receipt_path).toBe(dispatchReceiptPath(outputFile))
    expect(envelope.args.task).toBe(taskText)
    expect(manifest.requests[0]).not.toHaveProperty('openclaw')
  })

  it('discriminates planner rounds in the agent label', () => {
    const envelope = dispatchOf(buildPlannerManifest({
      runDir, taskText, outputFile, round: 2,
    }).requests[0])
    expect(envelope.args.label).toBe('analyze-wdio-r2')
  })

  it('numbers inventory and draft paths so materialize can write them', () => {
    const paths = requiredOutputPaths(taskText)
    expect(paths).toEqual([inventoryPath, reusePath, outputFile])
    expect(taskText).toContain(CHECKOUT)
    expect(taskText).toContain(extractPath)
    expect(taskText).toContain(automationRequirementsPath(runDir))
    expect(taskText).toMatch(/not the sole case source/i)
    expect(taskText).toContain(CONTRACT_SCHEMA_VERSION_V2)
    expect(taskText).toContain('add a folder-filter suite')
    expect(taskText).toMatch(/MAY add a requirement/i)
    expect(taskText).toContain('wdio-page-object-reuse/v1')
    expect(taskText).toMatch(/similar specs.*actual calls.*wiring/i)
    expect(taskText).toMatch(/reuse_existing.*extend_existing.*new_surface/i)
    expect(taskText).not.toContain(LIVE_WEB_DOSSIER)
    expect(taskText).not.toMatch(/password\s*[:=]\s*\S+/i)
    expect(taskText).not.toMatch(/\{\{[A-Z_]+\}\}/)
  })

  it('includes history and feedback paths on a revision prompt and omits a password value', () => {
    const revised = fillPlannerTask({
      feature: 'FEAT-SYN',
      requestText: 'add a folder-filter suite',
      requestKind: 'prose',
      requestValue: 'add a folder-filter suite',
      qaPlanPath: '/tmp/qa_plan_final.md',
      extractPath,
      checkoutRoot: CHECKOUT,
      inventoryPath,
      reuseEvidencePath: reusePath,
      draftPath: outputFile,
      requirementsPath: automationRequirementsPath(runDir),
      priorContractPath: historyContractPath(runDir, 1),
      priorPlanPath: historyPlanPath(runDir, 1),
      planFeedbackPath: planFeedbackMarkdownPath(runDir, 1),
    })
    expect(revised).toContain(automationRequirementsPath(runDir))
    expect(revised).toContain(historyContractPath(runDir, 1))
    expect(revised).toContain(historyPlanPath(runDir, 1))
    expect(revised).toContain(planFeedbackMarkdownPath(runDir, 1))
    expect(revised).toMatch(/does not approve/i)
    expect(revised).not.toMatch(/password\s*[:=]\s*\S+/i)
    expect(revised).not.toContain('s3-author-secret-xyz')
    expect(revised).not.toMatch(/\{\{[A-Z_]+\}\}/)
  })
})

describe('references/planner-task.md and automation-contract.md', () => {
  const FORBIDDEN = [
    'BCED-5250',
    'ItemInfo_Description',
    'itemInfoDescription',
    'homeDashboard',
    'homeReport',
    'folderDocument',
    'folderReport',
    'TC81200_1',
  ]
  const TOKENS = [
    '{{FEATURE}}',
    '{{REQUEST_TEXT}}',
    '{{REQUEST_KIND}}',
    '{{REQUEST_VALUE}}',
    '{{QA_PLAN_PATH}}',
    '{{EXTRACT_PATH}}',
    '{{CHECKOUT_ROOT}}',
    '{{INVENTORY_PATH}}',
    '{{REUSE_EVIDENCE_PATH}}',
    '{{DRAFT_PATH}}',
    '{{CONTRACT_SCHEMA_VERSION}}',
    '{{AUTOMATION_REQUIREMENTS_PATH}}',
    '{{REVISION_INPUTS}}',
  ]

  it('keeps planner tokens and omits tracer literals', () => {
    const planner = readFileSync(join(SKILL_ROOT, 'references', 'planner-task.md'), 'utf8')
    const contract = readFileSync(join(SKILL_ROOT, 'references', 'automation-contract.md'), 'utf8')
    for (const token of TOKENS) {
      expect(planner, token).toContain(token)
    }
    expect(planner).toMatch(/^1\. `\{\{INVENTORY_PATH\}\}` —/m)
    expect(planner).toMatch(/^2\. `\{\{REUSE_EVIDENCE_PATH\}\}` —/m)
    expect(planner).toMatch(/^3\. `\{\{DRAFT_PATH\}\}` —/m)
    for (const needle of FORBIDDEN) {
      expect(planner, needle).not.toContain(needle)
      expect(contract, needle).not.toContain(needle)
    }
  })
})
