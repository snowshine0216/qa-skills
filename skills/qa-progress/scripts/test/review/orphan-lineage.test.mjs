import { test, expect } from 'vitest'
import { featureExecutions, lineageGaps } from '../../lib/review/executions.mjs'
test('orphan reclassification retains its view and dossiers without admitting a full execution TC total', () => {
  const rows = [{ key: 'SYN-1/view', lineage: { executionId: 'SYN-1/original', relation: 'reclassification', retestDossiers: ['audit/I-01.md'] },
    summary: { tc: { pass: 28, fail: 5, blocked: 66, notRun: 48, total: 147 } }, inProgress: true }]
  const [execution] = featureExecutions(rows)
  expect(execution.tc).toBeNull()
  expect(execution.orphan).toBe(true)
  expect(execution.inProgress).toBe(false)
  expect(execution.views).toHaveLength(1)
  expect(execution.retestDossiers).toEqual(['audit/I-01.md'])
  expect(lineageGaps([execution])).toMatchObject([{ code: 'feature-lineage-orphan', key: 'SYN-1/original' }])
})
