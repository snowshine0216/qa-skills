import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadContractFixture } from '../contract/loadFixture.mjs'
import { fillImplementerTask } from '../../lib/author/fillImplementerTask.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const SKILL_ROOT = resolve(HERE, '..', '..', '..')
const TEMPLATE_PATH = join(SKILL_ROOT, 'references', 'implementer-task.md')
const LIVE_WEB_DOSSIER = '/Users/xuyin/Documents/Repository/web-dossier'
const CONTRACT = loadContractFixture('synthetic-release')
const V2_CONTRACT = loadContractFixture('v2-six-case')

const TOKENS = Object.freeze([
  '{{WORKTREE}}',
  '{{FEATURE}}',
  '{{MODE}}',
  '{{SUITE_SLUG}}',
  '{{CONTRACT_PATH}}',
  '{{QA_PLAN_PATH}}',
  '{{INVENTORY_PATH}}',
  '{{REUSE_EVIDENCE_PATH}}',
  '{{PERMITTED_PATHS}}',
  '{{SELECTED_CASES}}',
  '{{USER_ROLES}}',
  '{{RECEIPT_PATH}}',
  '{{COVERAGE_RECEIPT_PATH}}',
  '{{BIND_MAP_PATH}}',
])

const FILL_INPUT = Object.freeze({
  worktreePath: '/tmp/wdio-wt',
  feature: 'FEAT-SYN',
  contract: CONTRACT,
  qaPlanPath: '/tmp/qa_plan_final.md',
  inventoryPath: '/tmp/source_inventory.json',
  reuseEvidencePath: '/tmp/page_object_reuse.json',
  contractPath: '/tmp/automation_contract.json',
  receiptPath: '/tmp/author_spawn_receipt.json',
  bindMapPath: '/tmp/bind_map.json',
})

describe('references/implementer-task.md', () => {
  it('is the single home for the current substitution tokens', () => {
    const doc = readFileSync(TEMPLATE_PATH, 'utf8')
    for (const token of TOKENS) {
      expect(doc, token).toContain(token)
    }
    expect(doc).toContain('Work only in `{{WORKTREE}}`')
    expect(doc).toContain('canonical procedure JSON')
    expect(doc).toContain('do not reparse `automation_plan.md`')
    expect(doc).toContain('{{COVERAGE_RECEIPT_PATH}}')
    expect(doc).toContain('author_coverage_receipt.json')
    expect(doc).not.toContain('Each listing includes id, purpose, objects, and spec_path')
    expect(doc).not.toContain('{{SPEC_ELIGIBLE}}')
    expect(doc).not.toContain('_01')
    expect(doc).not.toContain('_05')
    expect(doc).not.toContain('InfoWindow')
  })
})

describe('fillImplementerTask', () => {
  it('copies contract paths and tokens into the prompt', () => {
    const filled = fillImplementerTask(FILL_INPUT)

    expect(filled).toContain(FILL_INPUT.worktreePath)
    expect(filled).toContain(FILL_INPUT.feature)
    expect(filled).toContain(CONTRACT.mode)
    expect(filled).toContain(CONTRACT.suite_slug)
    expect(filled).toContain(FILL_INPUT.contractPath)
    expect(filled).toContain(FILL_INPUT.qaPlanPath)
    expect(filled).toContain(FILL_INPUT.inventoryPath)
    expect(filled).toContain(FILL_INPUT.reuseEvidencePath)
    expect(filled).toContain(FILL_INPUT.receiptPath)
    expect(filled).toContain(FILL_INPUT.bindMapPath)
    expect(filled).toMatch(/mechanical helper/i)
    expect(filled).toMatch(/never paste GUIDs/i)
    expect(filled).toMatch(/empty .*no map/i)
    expect(filled).toMatch(/reuse_existing.*extend_existing.*new_surface/i)
    expect(filled).toMatch(/repository-owned.*checker/i)
    expect(filled).toMatch(/plan revision/i)
    expect(filled).toContain(CONTRACT.config_path)
    expect(filled).toContain(CONTRACT.spec_paths[0])
    expect(filled).toContain(CONTRACT.selected_cases[0].id)
    expect(filled).toContain(CONTRACT.selected_cases[0].purpose)
    expect(filled).toContain(
      `${CONTRACT.selected_cases[0].id} | ${CONTRACT.selected_cases[0].purpose} | none | ${CONTRACT.selected_cases[0].spec_path}`,
    )
    expect(filled).toContain(CONTRACT.user_roles[0].role)
    expect(filled).not.toMatch(/\{\{[A-Z_]+\}\}/)
    expect(filled).not.toContain(LIVE_WEB_DOSSIER)
    expect(filled).not.toContain('_01')
    expect(filled).not.toContain('InfoWindow')
  })

  it('does not mutate the input', () => {
    const input = { ...FILL_INPUT }
    const before = JSON.stringify(input)
    fillImplementerTask(input)
    expect(JSON.stringify(input)).toBe(before)
  })

  it('embeds canonical v2 procedures instead of a markdown reparse', () => {
    const filled = fillImplementerTask({
      ...FILL_INPUT,
      feature: 'BCIN-9016',
      contract: V2_CONTRACT,
      coverageReceiptPath: '/tmp/author_coverage_receipt.json',
    })
    const first = V2_CONTRACT.selected_cases[0]
    expect(filled).toContain('"action":')
    expect(filled).toContain('"expected":')
    expect(filled).toContain(first.procedure.steps[0].action)
    expect(filled).toContain(first.procedure.steps[0].expected)
    expect(filled).toContain(V2_CONTRACT.selected_cases[5].procedure.steps[1].action)
    expect(filled).toContain(V2_CONTRACT.coverage_map[6].disposition)
    expect(filled).toContain('react-unit#zero-payload')
    expect(filled).toContain('/tmp/author_coverage_receipt.json')
    expect(filled).toContain('canonical procedure JSON')
    expect(filled).not.toContain(
      `${first.id} | ${first.purpose} | ${first.objects.join(', ')} | ${first.spec_path}`,
    )
    expect(filled).not.toMatch(/\{\{[A-Z_]+\}\}/)
  })
})
