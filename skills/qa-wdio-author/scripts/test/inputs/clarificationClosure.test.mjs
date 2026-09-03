import { describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  CLOSURE_INVALID,
  CLOSURE_MISSING,
  consumeAdjacentClarification,
} from '../../lib/inputs/clarificationClosure.mjs'

describe('consumeAdjacentClarification messages', () => {
  it('pins packed missing and invalid strings for inputs-unconfirmed', () => {
    expect(CLOSURE_MISSING).toMatch(/qa_clarification_closure.json is missing/)
    expect(CLOSURE_INVALID).toMatch(/qa_clarification_closure.json is invalid/)
  })

  it('treats a missing path as absence, not unreadable', async () => {
    const result = await consumeAdjacentClarification({
      qaPlanPath: '/tmp/does-not-exist/qa_plan_final.md',
      planText: '# plan\n',
      sidecar: null,
      legacyPlan: false,
      env: {},
    })
    expect(result).toEqual({ ok: false, fallback: false, missing: [CLOSURE_MISSING] })
  })

  it('treats present JSON null as invalid even with --legacy-plan', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'qa-wdio-closure-null-'))
    try {
      const qaPlanPath = join(dir, 'qa_plan_final.md')
      writeFileSync(qaPlanPath, '# plan\n')
      writeFileSync(join(dir, 'qa_clarification_closure.json'), 'null')
      const result = await consumeAdjacentClarification({
        qaPlanPath,
        planText: '# plan\n',
        sidecar: null,
        legacyPlan: true,
        env: {},
      })
      expect(result).toEqual({ ok: false, fallback: false, missing: [CLOSURE_INVALID] })
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
