import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, readFileSync, rmSync, unlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { confirmInputs } from '../../lib/inputs/confirmInputs.mjs'
import { parseArgs } from '../../lib/cli/parseArgs.mjs'
import { loadAuthorConfig } from '../../lib/cli/loadConfig.mjs'
import { buildClarificationClosure } from '../../../../qa-plan-orchestrator/scripts/lib/clarification/closure.mjs'
import { planSha256 } from '../../../../qa-plan-orchestrator/scripts/lib/automationRequirements/schema.mjs'
import { defaultTask } from '../../lib/pipeline/runState.mjs'

const CONFIG = loadAuthorConfig()
describe('generic supplied plan intake', () => {
  let dir
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'wdio-generic-input-')) })
  afterEach(() => { rmSync(dir, { recursive: true, force: true }) })
  const confirm = (qaPlan, extra = [], task) => {
    const parsed = parseArgs(['FEAT-1', '--qa-plan', qaPlan, '--automation-user', 'eligible', ...extra], CONFIG)
    return confirmInputs({ task: task || defaultTask('FEAT-1', parsed), parsed, runDir: dir, mainRoot: dir })
  }

  it.each(['# Freeform\nOpen a report. Expect its title.\n', '| Case | Action | Expected |\n| x | Open | Title |\n'])('accepts whole plan text without producer metadata', async text => {
    const path = join(dir, 'human test plan.txt')
    writeFileSync(path, text)
    const result = await confirm(path)
    expect(result.missing).toEqual([])
    expect(result.task.plan_input.contract_schema_version).toBe('wdio-author-contract/v2')
    expect(readFileSync(result.task.plan_input.text_path, 'utf8')).toBe(text)
    expect(readFileSync(result.task.plan_input.original_snapshot, 'utf8')).toBe(text)
  })

  it.each(['{broken', JSON.stringify({ plan_sha256: 'stale', requirements: [] })])('uses generic intake despite unusable adjacent metadata', async sidecar => {
    const path = join(dir, 'plan.md')
    writeFileSync(path, 'Manual exploratory review of colors.\n')
    writeFileSync(join(dir, 'qa_automation_requirements.json'), sidecar)
    writeFileSync(join(dir, 'qa_clarification_closure.json'), '{broken')
    const result = await confirm(path)
    expect(result.missing).toEqual([])
    expect(result.task.plan_input.contract_schema_version).toBe('wdio-author-contract/v2')
    expect(result.task.plan_input.clarification_sha256).toBeUndefined()
  })

  it('ignores structurally shaped metadata with unusable requirement content', async () => {
    const path = join(dir, 'plan.md')
    writeFileSync(path, 'Open report; expect saved data.\n')
    const sidecar = JSON.parse(readFileSync(new URL('./fixtures/qpo-sidecar-mixed.json', import.meta.url)))
    sidecar.plan_sha256 = planSha256(readFileSync(path, 'utf8'))
    sidecar.requirements[0].source = null
    writeFileSync(join(dir, 'qa_automation_requirements.json'), JSON.stringify(sidecar))
    const result = await confirm(path)
    expect(result.missing).toEqual([])
    expect(result.task.plan_input.enrichment).toBeNull()
  })

  it.each(['absent', 'unclosed', 'stale', 'malformed'])('ignores %s closure metadata without rejecting the plan', async variant => {
    const path = join(dir, 'plan.md')
    writeFileSync(path, 'Open report; expect saved data.\n')
    const digest = planSha256(readFileSync(path, 'utf8'))
    const sidecar = JSON.parse(readFileSync(new URL('./fixtures/qpo-sidecar-mixed.json', import.meta.url)))
    writeFileSync(join(dir, 'qa_automation_requirements.json'), JSON.stringify({ ...sidecar, plan_sha256: digest }))
    const closure = buildClarificationClosure({ featureId: 'FEAT-1', planSha256: digest, claims: [], now: '2026-09-03T12:00:00Z' })
    if (variant === 'unclosed') closure.status = 'open'
    if (variant === 'stale') closure.plan_sha256 = '0'.repeat(64)
    if (variant !== 'absent') writeFileSync(join(dir, 'qa_clarification_closure.json'), variant === 'malformed' ? '{broken' : JSON.stringify(closure))
    const result = await confirm(path)
    expect(result.missing).toEqual([])
    expect(result.task.plan_input.contract_schema_version).toBe('wdio-author-contract/v2')
    expect(result.task.plan_input.clarification_sha256).toBeUndefined()
  })

  it('freezes both source bytes and text across edits and deletion of the supplied file', async () => {
    const path = join(dir, 'pasted-plan.md')
    writeFileSync(path, 'BCIN-9416_01: open; expect a title.\n')
    const first = await confirm(path)
    unlinkSync(path)
    const second = await confirm(path, ['--resume'], first.task)
    expect(second.missing).toEqual([])
    expect(second.task.plan_input).toEqual(first.task.plan_input)
    expect(readFileSync(second.task.plan_input.text_path, 'utf8')).toContain('BCIN-9416_01')
  })

  it.each(['pdf', 'docx', 'xlsx'])('preserves a %s attachment and uses reader-materialized text', async extension => {
    const path = join(dir, `plan.${extension}`)
    const bytes = Buffer.from(extension === 'pdf' ? '%PDF-1.7\n\x00binary document' : 'PK\x03\x04\x00binary document')
    writeFileSync(path, bytes)
    const text = join(dir, 'reader-output.md')
    writeFileSync(text, '# Page 1\nOpen report; expect data.\n')
    const result = await confirm(path, ['--plan-text', text])
    expect(result.missing).toEqual([])
    expect(readFileSync(result.task.plan_input.original_snapshot)).toEqual(bytes)
    expect(readFileSync(result.task.plan_input.text_path, 'utf8')).toContain('# Page 1')
    expect(result.task.plan_input.reader).toBe('extracted')
  })

  it('halts on frozen source corruption instead of silently changing resume identity', async () => {
    const path = join(dir, 'plan.md')
    writeFileSync(path, 'Open report; expect saved data.')
    const first = await confirm(path)
    writeFileSync(first.task.plan_input.text_path, 'changed snapshot')
    const result = await confirm(path, ['--resume'], first.task)
    expect(result.missing.join('\n')).toMatch(/frozen plan source changed/)
    expect(result.task.plan_input).toEqual(first.task.plan_input)
  })

  it('requests extraction of a document rather than interpreting its bytes as prose', async () => {
    const path = join(dir, 'plan.docx')
    writeFileSync(path, Buffer.from('PK\x03\x04binary'))
    const result = await confirm(path)
    expect(result.missing.join('\n')).toMatch(/reader.*--plan-text/i)
    expect(result.task.plan_input).toBeUndefined()
  })
})
