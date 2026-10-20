/** Public runStage v2 default: bounded JSON descriptions, then Markdown Setup shards. */
import { describe, it, expect } from 'vitest'
import { existsSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { sha256Bytes } from '../../../../lib/canonical-json.mjs'
import { readEvents } from '../lib/unit-commit/eventsLogger.mjs'
import {
  seedV2RunDir, runTestPlanStage, readWaveManifest, readRunJson,
  descriptionInputs, writeDescriptionDrafts,
} from './test-plan/fixtures/v2Dispatch.mjs'

function assertSpawn(result) {
  expect(result.stderr || '').not.toMatch(/UnhandledPromiseRejection/)
  expect(result.status, result.stderr).toBe(0)
  expect(result.stdout).toMatch(/SPAWN_MANIFEST:/)
}

async function assertDescriptionWave(runDir) {
  assertSpawn(runTestPlanStage(runDir))
  expect(existsSync(join(runDir, 'test_progress'))).toBe(false)
  expect(existsSync(join(runDir, 'test_progress.md'))).toBe(false)
  const inputs = await descriptionInputs(runDir)
  const { wave, context, packets } = inputs
  const manifest = context.coverageManifest
  expect(manifest.coverage_contract_version).toBe(2)
  expect(manifest.checks.length).toBeGreaterThan(0)
  expect(context.sourcePlanSha256).toBe(sha256Bytes(readFileSync(join(runDir, 'context/qa_plan_input.md'))))
  expect(wave.requests).toHaveLength(1) // One provisional packet does not mean one final shard.
  expect(new Set(wave.requests.map((r) => r.packet_id)).size).toBe(wave.requests.length)
  for (const request of wave.requests) {
    const packet = packets.find((p) => p.id === request.packet_id)
    expect(packet).toBeDefined()
    expect(packet.identity.coverage_manifest_content_hash).toBe(manifest.content_hash)
    expect(packet.identity.source_plan_sha256).toBe(context.sourcePlanSha256)
    expect(request.dispatch.agentName).toBe('qa-test-planner')
    expect(request.dispatch.args.output_format).toBe('json')
    expect(request.dispatch.args.task).toBe(packet.prompt)
    expect(Buffer.byteLength(request.dispatch.args.task)).toBeLessThanOrEqual(64 * 1024)
    expect(request.dispatch.args.output_file).toBe(join(runDir, '.staging/checkpoint-descriptions', `${packet.id}.json`))
    expect(request.attempt).toBe(1)
  }
  const browserIds = manifest.execution_units.filter((u) => u.kind === 'browser').map((u) => u.id)
  expect(packets.flatMap((p) => p.checkIds)).toEqual(manifest.checks.filter((c) => browserIds.includes(c.unit_id)).map((c) => c.check_id))
  return inputs
}

function assertProseBindings(runDir, prompt, staged, checks, unitIds) {
  const presentation = readRunJson(runDir, 'test_progress/checkpoints.json')
  const entries = presentation.entries.filter((e) => checks.some((c) => c.check_id === e.check_id))
  expect(entries.map((e) => e.check_id)).toEqual(checks.map((c) => c.check_id))
  expect(staged).toContain('**Checks:**')
  const yourUnits = prompt.split(/## Your Units \(shard "[^"]+"\)\n\n/)[1]
    .split('\n\n## Frozen Checkpoint Descriptions')[0].trimEnd()
  const humanRows = checkRows(yourUnits)
  const stagedRows = checkRows(staged)
  expect(yourUnits).toBe(staged.trimEnd())
  expect(humanRows).toEqual(stagedRows)
  const orderedEntries = unitIds.flatMap((unitId) => entries.filter((entry) => entry.unit_id === unitId))
  expect(humanRows).toEqual(orderedEntries.map((entry) => `- [ ] ${entry.text}`))
  for (const row of humanRows) for (const check of checks) expect(row).not.toContain(check.check_id)
  // Structured frozen bindings retain IDs separately from human checklist rows.
  const bindingJson = prompt.split('## Frozen Checkpoint Descriptions (immutable)\n\n')[1]?.split('\n')[0]
  expect(JSON.parse(bindingJson)).toEqual(entries)
  for (const entry of entries) {
    expect(staged).toContain(`- [ ] ${entry.text}`)
    expect(staged).not.toContain(entry.check_id)
    expect(entry.source_refs.length).toBeGreaterThan(0)
  }
}

function checkRows(markdown) {
  return markdown.split('**Checks:**\n').slice(1)
    .flatMap((section) => section.split('\n').filter((line) => /^- \[[ x✓]\] /.test(line)))
}

function assertSetupWave(runDir) {
  const wave = readWaveManifest(runDir)
  const descriptor = readRunJson(runDir, 'test_progress/manifest.json')
  const manifest = readRunJson(runDir, 'coverage_execution_manifest.json')
  const shardIds = wave.requests.map((r) => r.shard_id)
  expect(wave.requests.length).toBeGreaterThan(1) // Library + BIWeb remain a genuine shard wave.
  expect(shardIds.sort()).toEqual(descriptor.shards.map((s) => s.id).sort())
  expect(new Set(shardIds).size).toBe(wave.requests.length)
  expect(shardIds.every((id) => /^[a-z]+-\d{2}$/.test(id))).toBe(true)
  expect(new Set(wave.requests.map((r) => r.dispatch.args.output_file)).size).toBe(wave.requests.length)
  for (const request of wave.requests) {
    const args = request.dispatch.args
    const shard = descriptor.shards.find((s) => s.id === request.shard_id)
    expect(request.dispatch.agentName).toBe('qa-test-planner')
    expect(args.output_format).toBe('markdown')
    expect(args.output_file).toBe(join(runDir, '.staging/test_progress', `${shard.id}.md`))
    expect(args.output_file).not.toBe(join(runDir, 'test_progress.md'))
    const staged = readFileSync(args.output_file, 'utf8')
    expect(staged).toBe(readFileSync(join(runDir, 'test_progress/shards', shard.file), 'utf8'))
    expect(args.task).toMatch(/### [\w-]+--[\w-]+--(authoring|consumption)\b/)
    expect(args.task).toContain('**Checks:**')
    expect(args.task).not.toMatch(/## Manual Execution/)
    for (const unitId of shard.unit_ids) expect(staged).toContain(`<!-- unit: ${unitId} -->`)
    assertProseBindings(runDir, args.task, staged, manifest.checks.filter((c) => shard.unit_ids.includes(c.unit_id)), shard.unit_ids)
  }
  return wave
}

describe('runStage test_plan — live v2 two-phase planner dispatch', () => {
  it('authors bounded JSON first, then dispatches every pending prose Setup shard with manifest bindings and staging paths', { timeout: 45000 }, async () => {
    const runDir = seedV2RunDir('CC-V2-DISPATCH-FRESH')
    try {
      const inputs = await assertDescriptionWave(runDir)
      writeDescriptionDrafts(inputs)
      const manifestBefore = readFileSync(join(runDir, 'coverage_execution_manifest.json'))
      assertSpawn(runTestPlanStage(runDir))
      assertSetupWave(runDir)
      expect(readRunJson(runDir, 'test_progress/manifest.json').checkpoint_presentation.format).toBe('prose-v1')
      expect(readFileSync(join(runDir, 'coverage_execution_manifest.json'))).toEqual(manifestBefore)
    } finally { rmSync(runDir, { recursive: true, force: true }) }
  })

  it('stray untyped review_feedback.md leaves both description and Setup base waves unaffected', { timeout: 45000 }, async () => {
    const feedback = '## Coverage Gate Violations (non-waivable)\n\n' +
      '- **missing_unit**: {"unit_id":"scenario-01--Library-Report--authoring"}\n'
    const runDir = seedV2RunDir('CC-V2-DISPATCH-STRAY-FEEDBACK', { reviewFeedback: feedback })
    try {
      const inputs = await assertDescriptionWave(runDir)
      writeDescriptionDrafts(inputs)
      assertSpawn(runTestPlanStage(runDir))
      const setup = assertSetupWave(runDir)
      for (const request of [...inputs.wave.requests, ...setup.requests]) {
        expect(request.dispatch.args.task).not.toContain('## Previous Review Feedback')
        expect(request.dispatch.args.task).not.toContain(feedback)
        expect(request.rewrite_request_id).toBeUndefined()
      }
      expect(inputs.packets.every((p) => p.identity.rewrite_requests.length === 0)).toBe(true)
      expect((await readEvents(runDir)).filter((e) => e.kind === 'review_rewrite_requested')).toEqual([])
      expect(readFileSync(join(runDir, 'review_feedback.md'), 'utf8')).toBe(feedback)
    } finally { rmSync(runDir, { recursive: true, force: true }) }
  })

  it('fresh freeze seeds all browser task.scenarios pending and same-process description saveState preserves them', { timeout: 45000 }, async () => {
    const runDir = seedV2RunDir('CC-V2-DISPATCH-SEED-SURVIVES')
    try {
      await assertDescriptionWave(runDir)
      const manifest = readRunJson(runDir, 'coverage_execution_manifest.json')
      const browserUnitIds = manifest.execution_units.filter((u) => u.kind === 'browser').map((u) => u.id)
      expect(browserUnitIds.length).toBeGreaterThan(0)
      const task = readRunJson(runDir, 'task.json')
      expect(task.scenarios.map((s) => s.id).sort()).toEqual([...browserUnitIds].sort())
      expect(task.scenarios.every((s) => s.status === 'pending')).toBe(true)
    } finally { rmSync(runDir, { recursive: true, force: true }) }
  })
})
