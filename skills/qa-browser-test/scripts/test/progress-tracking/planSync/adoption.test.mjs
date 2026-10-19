import { afterEach, describe, expect, it } from 'vitest'
import { readFile, writeFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { syncPlan } from '../../../lib/progress-tracking/planSync.mjs'
import { buildManifest } from '../../../lib/coverage-contract/manifestBuilder.mjs'
import { freezeManifest } from '../../../lib/coverage-contract/manifestFreeze.mjs'
import { parseQaPlan } from '../../../lib/test-plan/parseQaPlan.mjs'
import { sha256Bytes } from '../../../../../../lib/canonical-json.mjs'
import { fixture, tree, json } from '../planSync.fixtures.mjs'

const dirs = []
afterEach(async () => { await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true }))) })
async function adopted() {
  const f = await fixture(); dirs.push(f.runDir)
  const source = f.source.replaceAll('metric-data-type = Date; String; Char; Date', 'metric-data-type = Decimal; String; Char; Decimal')
  const objects = { ...f.objects,
    strategy_objects: f.objects.strategy_objects.map((o) => ({ ...o, covers_iterates: o.covers_iterates.map((c) => ({ ...c, values: [...c.values, 'Decimal'] })) })),
    iteration_fixture_bindings: f.objects.iteration_fixture_bindings.map((b) => b.source_scenario_id === 'scenario-01' && b.value === 'Date' ? { ...b, value: 'Decimal' } : b) }
  const manifest = freezeManifest(buildManifest({ parsedPlan: parseQaPlan(source), objectsToCreate: objects, envBuildIdentity: { project: 'SYNTHETIC', env: 'test' } }))
  const original = await readFile(f.path, 'utf8')
  const end = original.indexOf('<!-- unit: scenario-02')
  const text = (original.slice(0, end).replaceAll('metric-data-type = Date', 'metric-data-type = Decimal') + original.slice(end))
    .replace('<natural language instruction — navigate to the fixture and prepare for checks>', 'Preserve authored setup exactly')
  const bindings = text.split('\n').reduce((acc, line) => {
    if (line.startsWith('<!-- unit:')) return { ...acc, unit: /unit: (\S+)/.exec(line)[1] }
    if (!line.includes('metric-data-type = Decimal')) return acc
    const check = manifest.checks.find((c) => c.unit_id === acc.unit && c.value === 'Decimal')
    return { ...acc, bindings: [...acc.bindings, { unit_id: acc.unit, shard_file: f.progress.shards[0].file,
      authored_line_sha256: sha256Bytes(line), check_id: check.check_id }] }
  }, { bindings: [], unit: null }).bindings
  const excluded = f.progress.shards[0].unit_ids[1]
  const evidence = '**Notes:** Explicitly excluded from this execution scope.'
  const authored = text.replace(`### ${excluded}`, `### ${excluded}`).replace(/(?=<!-- unit:)/, '')
  // Put the exclusion in its owned unit's Notes, leaving every unit/check present.
  const nextAnchor = authored.indexOf('<!-- unit:', authored.indexOf(`<!-- unit: ${excluded}`) + 1)
  const withExclusion = authored.slice(0, nextAnchor) + evidence + '\n' + authored.slice(nextAnchor)
  await writeFile(f.path, withExclusion)
  await writeFile(join(f.runDir, 'adopt-source.md'), source)
  await writeFile(join(f.runDir, 'adopt-objects.json'), json(objects))
  const hashes = Object.fromEntries(Object.entries(await tree(f.runDir)).filter(([path]) => !path.startsWith('adopt-')))
  const packet = { schema_version: 1, previous_manifest_hash: f.manifest.content_hash, input_hashes: hashes,
    source_plan: { path: 'adopt-source.md', sha256: sha256Bytes(source) }, objects: { path: 'adopt-objects.json', sha256: sha256Bytes(json(objects)) },
    check_bindings: bindings, excluded_units: [{ unit_id: excluded, shard_file: f.progress.shards[0].file, evidence_sha256: sha256Bytes(evidence) }] }
  const adoptionPath = join(f.runDir, 'adoption.json')
  await writeFile(adoptionPath, json(packet))
  return { ...f, packet, adoptionPath, manifest, withExclusion, excluded }
}

describe('explicit hash-bound semantic adoption', () => {
  it('rebuilds IDs, fixture bindings, scope and snapshot while preserving authored prose/exclusions', async () => {
    const f = await adopted()
    const before = await tree(f.runDir)
    expect(await syncPlan(f.runDir, { dryRun: true, adoptionPath: f.adoptionPath })).toMatchObject({ status: 'valid' })
    expect(await tree(f.runDir)).toEqual(before)
    await syncPlan(f.runDir, { adoptionPath: f.adoptionPath })
    expect(JSON.parse(await readFile(join(f.runDir, 'coverage_execution_manifest.json'))).content_hash).toBe(f.manifest.content_hash)
    const result = await readFile(f.path, 'utf8')
    const withoutIds = (value) => value.replace(/`[a-f0-9]{64}`/g, '`ID`')
    expect(withoutIds(result)).toBe(withoutIds(f.withExclusion))
    const scope = JSON.parse(await readFile(join(f.runDir, 'execution_scope.json')))
    expect(scope.excluded_ids).toEqual([f.excluded])
    expect(scope.source_digest).toBe(f.manifest.content_hash)
    const task = JSON.parse(await readFile(join(f.runDir, 'task.json')))
    expect(task.scenarios.find((s) => s.id === f.excluded).status).toBe('out_of_scope')
    expect(JSON.stringify(task)).not.toContain('password')
  })

  it.each(['stale', 'foreign', 'oracle', 'missing-hash', 'ready-fixture'])('rejects %s adoption without publication', async (kind) => {
    const f = await adopted()
    let packet = f.packet
    if (kind === 'stale') packet = { ...packet, previous_manifest_hash: '0'.repeat(64) }
    if (kind === 'foreign') packet = { ...packet, check_bindings: [{ ...packet.check_bindings[0], check_id: f.manifest.checks.find((c) => c.unit_id !== packet.check_bindings[0].unit_id).check_id }] }
    if (kind === 'missing-hash') packet = { ...packet, input_hashes: {} }
    if (kind === 'oracle') {
      await writeFile(f.path, f.withExclusion.replace('metric-data-type = Decimal', 'metric-data-type = foreign oracle'))
      packet = { ...packet, input_hashes: await tree(f.runDir) }
    }
    if (kind === 'ready-fixture') {
      const path = join(f.runDir, 'adopt-objects.json')
      const objects = JSON.parse(await readFile(path)); objects.strategy_objects[0].created = true
      await writeFile(path, json(objects))
      packet = { ...packet, objects: { ...packet.objects, sha256: sha256Bytes(json(objects)) } }
    }
    await writeFile(f.adoptionPath, json(packet))
    const before = await tree(f.runDir)
    await expect(syncPlan(f.runDir, { adoptionPath: f.adoptionPath })).rejects.toMatchObject({ code: expect.stringMatching(/SYNC_|PROGRESS_/) })
    expect(await tree(f.runDir)).toEqual(before)
  })
})
