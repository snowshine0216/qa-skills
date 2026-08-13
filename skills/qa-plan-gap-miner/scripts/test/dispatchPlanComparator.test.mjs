import { describe, it, expect, afterEach, beforeEach } from 'vitest'
import { mkdtempSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { dispatchPlanComparator } from '../lib/dispatchPlanComparator.mjs'

function tmp() { return mkdtempSync(join(tmpdir(), 'dpc-')) }

describe('dispatchPlanComparator', () => {
  const origRuntime = process.env.SUBAGENT_RUNTIME
  let logs = []
  const origLog = console.log
  beforeEach(() => { logs = []; console.log = (m) => logs.push(String(m)) })
  afterEach(() => { console.log = origLog; if (origRuntime === undefined) delete process.env.SUBAGENT_RUNTIME; else process.env.SUBAGENT_RUNTIME = origRuntime })

  it('writes manifest + _meta.json and logs SPAWN_MANIFEST: <path>', () => {
    const d = tmp()
    const a = join(d, 'a.md'); const b = join(d, 'b.md'); writeFileSync(a, 'AAAA'); writeFileSync(b, 'BBBBB')

    dispatchPlanComparator({ planAPath: a, planBPath: b, labelA: 'BCED-4819', labelB: 'copy-group-plan', runDir: d })

    const manifestPath = join(d, 'spawn_manifest_plan_comparator.json')
    const metaPath = join(d, '_meta.json')
    expect(existsSync(manifestPath)).toBe(true)
    expect(existsSync(metaPath)).toBe(true)
    expect(logs.some(l => l.startsWith('SPAWN_MANIFEST:') && l.includes('spawn_manifest_plan_comparator.json'))).toBe(true)

    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
    expect(manifest.requests[0].dispatch.agentName).toBe('qa-plan-comparator')
    expect(manifest.requests[0].dispatch.args.label).toContain('plan-compare-')
    expect(manifest.requests[0].dispatch.args.output_file).toBe(join(d, 'plan_comparison.json'))
    expect(manifest.requests[0].dispatch.args.task).toContain('BCED-4819')
    expect(manifest.requests[0].dispatch.args.task).toContain('copy-group-plan')

    const meta = JSON.parse(readFileSync(metaPath, 'utf8'))
    expect(meta.agent_name).toBe('qa-plan-comparator')
    expect(meta.input_byte_counts.plan_a_md).toBe(4)
    expect(meta.input_byte_counts.plan_b_md).toBe(5)
    expect(meta.plan_a_label).toBe('BCED-4819')
    expect(meta.plan_b_label).toBe('copy-group-plan')
  })

  it('emits an extra note under SUBAGENT_RUNTIME=claude', () => {
    process.env.SUBAGENT_RUNTIME = 'claude'
    const d = tmp()
    const a = join(d, 'a.md'); const b = join(d, 'b.md'); writeFileSync(a, 'A'); writeFileSync(b, 'B')
    dispatchPlanComparator({ planAPath: a, planBPath: b, labelA: 'L1', labelB: 'L2', runDir: d })
    expect(logs.some(l => /SUBAGENT_RUNTIME=claude/.test(l))).toBe(true)
  })
})
