import { it, expect } from 'vitest'
import { writeFile, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fixture, json, cli, attemptPath, retirementPath, mark, events, writeMeasuredResult, commit } from './recoveryRetirementFixtures.mjs'
it('superseded real actor settles exact measured time before only the current probe can resolve', async () => {
  const f = await fixture(), old = JSON.parse(f.request().stdout).auxiliary
  expect(mark(f.runDir, old).status).toBe(0)
  const successor = f.request()
  expect(successor.status, successor.stderr).toBe(0)
  const waiting = JSON.parse(successor.stdout)
  expect(waiting.auxiliary.status).toBe('awaiting_settlement')
  expect(await json(retirementPath(f.runDir, old)).catch(e => e.code)).toBe('ENOENT')
  const plan = join(f.runDir, 'coverage_execution_manifest.json'), journal = join(f.runDir, 'coverage_v3_unit_journal.json')
  await writeFile(plan, '{"frozen":"plan"}'); await writeFile(journal, '{"frozen":"journal"}')
  await writeMeasuredResult(f.runDir, old)
  expect(commit(f.runDir, old).status).toBe(0)
  expect(commit(f.runDir, old).status).toBe(0)
  const priorEvents = await events(f.runDir)
  expect(priorEvents.filter(e => e.type === 'reprobe_superseded')).toEqual([
    expect.objectContaining({ aux_id: old.aux_id, credit: false, successful: false }),
  ])
  expect(priorEvents.some(e => e.type === 'blocker_resolved')).toBe(false)
  const input = join(f.runDir, 'current-work.json')
  await writeFile(input, JSON.stringify(waiting.auxiliary.auxiliary_work))
  const prepared = cli('prepare-auxiliary', f.runDir, '--auxiliary-file', input)
  expect(prepared.status, prepared.stderr).toBe(0)
  const current = JSON.parse(prepared.stdout)
  expect(current.generation).toBe(2)
  expect((await json(attemptPath(f.runDir, current))).budget_provenance.reserved_active_seconds).toBe(299)
  expect(mark(f.runDir, current).status).toBe(0)
  await writeMeasuredResult(f.runDir, current)
  expect(commit(f.runDir, current).status).toBe(0)
  expect(commit(f.runDir, current).status).toBe(0)
  expect((await events(f.runDir)).filter(e => e.type === 'blocker_resolved')).toEqual([
    expect.objectContaining({ request_id: waiting.request_id, aux_id: current.aux_id }),
  ])
  expect(f.request().stderr).toContain('tuple allowance exhausted')
  expect(await readFile(plan, 'utf8')).toBe('{"frozen":"plan"}')
  expect(await readFile(journal, 'utf8')).toBe('{"frozen":"journal"}')
})
it('expiry of a real actor preserves the charge and never fabricates retirement', async () => {
  const f = await fixture(), old = JSON.parse(f.request().stdout).auxiliary
  expect(mark(f.runDir, old).status).toBe(0)
  await writeFile(attemptPath(f.runDir, old), JSON.stringify({ ...await json(attemptPath(f.runDir, old)),
    deadline: new Date(Date.now() - 1000).toISOString() }))
  expect(JSON.parse(f.request().stdout).auxiliary.status).toBe('awaiting_settlement')
  expect(await json(retirementPath(f.runDir, old)).catch(e => e.code)).toBe('ENOENT')
})
