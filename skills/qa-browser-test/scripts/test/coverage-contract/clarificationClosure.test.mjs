import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { createHash } from 'node:crypto'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { buildClarificationClosure } from '../../../../qa-plan-orchestrator/scripts/lib/clarification/closure.mjs'
import {
  readClarificationClosure,
  resolveClarificationForRun,
} from '../../lib/coverage-contract/clarificationClosure.mjs'

const PLAN = '# WIDGET-1\n'
const PLAN_SHA = createHash('sha256').update(PLAN).digest('hex')

describe('resolveClarificationForRun', () => {
  let runDir
  beforeEach(() => {
    runDir = mkdtempSync(join(tmpdir(), 'qabt-clarification-'))
    mkdirSync(join(runDir, 'context'), { recursive: true })
    writeFileSync(join(runDir, 'context', 'qa_plan_input.md'), PLAN)
  })
  afterEach(() => rmSync(runDir, { recursive: true, force: true }))

  it('returns present false from readClarificationClosure when the file is absent', async () => {
    expect(await readClarificationClosure(join(runDir, 'context'))).toEqual({
      present: false,
      closure: null,
    })
  })

  it('returns present true when the file parses to JSON null', async () => {
    writeFileSync(join(runDir, 'context', 'qa_clarification_closure.json'), 'null')
    expect(await readClarificationClosure(join(runDir, 'context'))).toEqual({
      present: true,
      closure: null,
    })
  })

  it('treats present JSON null as invalid even with the legacy switch', async () => {
    writeFileSync(join(runDir, 'context', 'qa_clarification_closure.json'), 'null')
    await expect(resolveClarificationForRun(runDir, { QA_CLARIFICATION_LEGACY: '1' }))
      .rejects.toMatchObject({ code: 'CLARIFICATION_CLOSURE_INVALID' })
  })

  it('treats unreadable JSON as present-invalid, not absence', async () => {
    writeFileSync(join(runDir, 'context', 'qa_clarification_closure.json'), '{ not json')
    await expect(resolveClarificationForRun(runDir, {})).rejects.toMatchObject({
      code: 'CLARIFICATION_CLOSURE_INVALID',
    })
  })

  it('accepts a closed adjacent closure on modern output', async () => {
    const closure = buildClarificationClosure({
      featureId: 'WIDGET-1', planSha256: PLAN_SHA, claims: [], now: '2026-09-03T12:00:00Z',
    })
    writeFileSync(join(runDir, 'context', 'qa_clarification_closure.json'), JSON.stringify(closure))
    const decision = await resolveClarificationForRun(runDir, {})
    expect(decision).toMatchObject({ ok: true, fallback: false })
  })
})
