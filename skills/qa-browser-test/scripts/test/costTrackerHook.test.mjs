import { describe, it, expect } from 'vitest'
import { spawnSync } from 'node:child_process'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const SKILL_ROOT = fileURLToPath(new URL('..', import.meta.url))
const HOOK = join(SKILL_ROOT, 'lib/costTrackerHook.mjs')

function runHook(args) {
  return spawnSync(process.execPath, [HOOK, ...args], { encoding: 'utf8' })
}

describe('costTrackerHook CLI', () => {
  it('start subcommand appends a start event to cost_events.jsonl', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'cost-hook-'))
    const { status } = runHook(['start', dir, 'dep'])
    expect(status).toBe(0)
    const raw = await readFile(join(dir, 'cost_events.jsonl'), 'utf8')
    const row = JSON.parse(raw.trim().split('\n')[0])
    expect(row.kind).toBe('start')
    expect(row.stage).toBe('dep')
    expect(typeof row.timestamp).toBe('string')
    await rm(dir, { recursive: true, force: true })
  })

  it('end subcommand appends an end event', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'cost-hook-'))
    runHook(['start', dir, 'dep'])
    const { status } = runHook(['end', dir, 'dep'])
    expect(status).toBe(0)
    const raw = await readFile(join(dir, 'cost_events.jsonl'), 'utf8')
    const rows = raw.trim().split('\n').map(l => JSON.parse(l))
    expect(rows).toHaveLength(2)
    expect(rows[1].kind).toBe('end')
    await rm(dir, { recursive: true, force: true })
  })

  it('exits 0 even when runDir does not exist (never fails parent stage)', () => {
    const { status } = runHook(['start', '/nonexistent/doesnotexist', 'foo'])
    expect(status).toBe(0)
  })

  it('aggregate subcommand builds cost_report.json + cost_report.md', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'cost-hook-'))
    runHook(['start', dir, 'dep'])
    runHook(['end', dir, 'dep'])
    const { status } = runHook(['aggregate', dir, '--run-id', 'R1'])
    expect(status).toBe(0)
    const json = JSON.parse(await readFile(join(dir, 'cost_report.json'), 'utf8'))
    expect(json.run_id).toBe('R1')
    expect(json.stages).toHaveLength(1)
    const md = await readFile(join(dir, 'cost_report.md'), 'utf8')
    expect(md).toContain('R1')
    await rm(dir, { recursive: true, force: true })
  })

  it('aggregate skips corrupt lines in cost_events.jsonl with a warning', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'cost-hook-'))
    const eventsPath = join(dir, 'cost_events.jsonl')
    const valid1 = JSON.stringify({ kind: 'start', stage: 'dep', attempt: 1, timestamp: '2026-04-18T00:00:00.000Z' })
    const valid2 = JSON.stringify({ kind: 'end', stage: 'dep', attempt: 1, timestamp: '2026-04-18T00:00:10.000Z' })
    await writeFile(eventsPath, `${valid1}\nnot-json-garbage\n${valid2}\n`, 'utf8')
    const { status } = runHook(['aggregate', dir, '--run-id', 'R-corrupt'])
    expect(status).toBe(0)
    const json = JSON.parse(await readFile(join(dir, 'cost_report.json'), 'utf8'))
    expect(json.run_id).toBe('R-corrupt')
    expect(json.stages).toHaveLength(1)
    await rm(dir, { recursive: true, force: true })
  })

  it('aggregate falls back to run_id "unknown" when --run-id has no value', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'cost-hook-'))
    runHook(['start', dir, 'dep'])
    runHook(['end', dir, 'dep'])
    const { status } = runHook(['aggregate', dir, '--run-id']) // No value after flag
    expect(status).toBe(0)
    const json = JSON.parse(await readFile(join(dir, 'cost_report.json'), 'utf8'))
    expect(json.run_id).toBe('unknown')
    await rm(dir, { recursive: true, force: true })
  })
})
