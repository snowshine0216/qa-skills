import { describe, it, expect } from 'vitest'
import { readFileSync, existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const GOLDENS_DIR = join(__dirname, '..', 'goldens')
const RULE3_CAL = join(GOLDENS_DIR, 'rubric-rule3.calibration.json')
const RULE3_SNAP = join(GOLDENS_DIR, 'rubric-rule3.plan-snapshot.md')
const BCIN_CAL = join(GOLDENS_DIR, 'BCIN-8337.calibration.json')

describe('rule-3 certification fixture', () => {
  it('the mini snapshot exists and carries both declaration grammars + an iterating step', () => {
    expect(existsSync(RULE3_SNAP)).toBe(true)
    const snap = readFileSync(RULE3_SNAP, 'utf8')
    expect(snap).toContain('- Applies to: Widget-Canvas/authoring')
    expect(snap).toContain('- Iterates: chart-type = Bar; Line; Pie')
    expect(snap).toContain('For each Iterates value')
  })

  it('the calibration set is v3, pins the mini snapshot, and has 5 labels (2 covered / 3 missed)', () => {
    const cal = JSON.parse(readFileSync(RULE3_CAL, 'utf8'))
    expect(cal.rubric_version).toBe('v3')
    expect(cal.plan_snapshot).toBe('rubric-rule3.plan-snapshot.md')
    expect(cal.labels).toHaveLength(5)
    expect(cal.labels.filter((l) => l.label === 'covered')).toHaveLength(2)
    expect(cal.labels.filter((l) => l.label === 'missed')).toHaveLength(3)
  })

  it('rule-3 leaf keys are globally distinct from the BCIN-8337 set (no judgeAgreement Map collision)', () => {
    const rule3 = JSON.parse(readFileSync(RULE3_CAL, 'utf8')).labels.map((l) => l.leaf)
    const bcin = JSON.parse(readFileSync(BCIN_CAL, 'utf8')).labels.map((l) => l.leaf)
    const union = [...rule3, ...bcin]
    expect(new Set(union).size).toBe(union.length)
  })
})
