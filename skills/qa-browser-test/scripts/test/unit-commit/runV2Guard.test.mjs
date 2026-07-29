// Final-review finding 2: the RUN-scoped v2 manifest guard shared by
// atomicUnitCommit.mjs (commitUnitLocked / commitCheckLocked) and reconciler.mjs
// (reconcileFromDisk). Its whole reason to exist is that a v2-shaped unitId is only ONE
// of a run's v2 identity signals — object commits never carry one — so the signal has to
// come from the run itself.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { assertRunV2Manifest, readRunScenarioIds } from '../../lib/unit-commit/runV2Guard.mjs'

const V2_ID = 'scenario-01--Library-Report--authoring'

const VALID_MANIFEST = {
  coverage_contract_version: 2,
  execution_units: [{ id: V2_ID, kind: 'browser', coverage_depth: 'master' }],
}

function writeTask(runDir, scenarios) {
  writeFileSync(join(runDir, 'task.json'), JSON.stringify({ run_id: 'R', stages: {}, scenarios }))
}

function writeScenarioResult(runDir, id) {
  mkdirSync(join(runDir, 'scenarios', id), { recursive: true })
  writeFileSync(join(runDir, 'scenarios', id, 'result.json'), JSON.stringify({ scenario_id: id, status: 'pass' }))
}

function writeManifest(runDir, content) {
  writeFileSync(join(runDir, 'coverage_execution_manifest.json'),
    typeof content === 'string' ? content : JSON.stringify(content))
}

describe('readRunScenarioIds', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'rv2-ids-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('is empty for a run with no task.json and no scenarios/ directory', async () => {
    expect(await readRunScenarioIds(runDir)).toEqual([])
  })

  it("collects task.json's tracked scenario ids", async () => {
    writeTask(runDir, [{ id: V2_ID }, { id: 'scenario-02' }])
    expect(await readRunScenarioIds(runDir)).toEqual([V2_ID, 'scenario-02'])
  })

  it('collects on-disk scenario ids that actually carry a result.json', async () => {
    writeScenarioResult(runDir, V2_ID)
    mkdirSync(join(runDir, 'scenarios', 'scenario-02--Library-Report--consumption'), { recursive: true })
    expect(await readRunScenarioIds(runDir)).toEqual([V2_ID])
  })

  it('degrades to the on-disk ids alone when task.json is corrupt JSON', async () => {
    writeFileSync(join(runDir, 'task.json'), '{not json')
    writeScenarioResult(runDir, V2_ID)
    expect(await readRunScenarioIds(runDir)).toEqual([V2_ID])
  })
})

describe('assertRunV2Manifest', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'rv2-guard-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('is a no-op for a v1 run with no v2 identity anywhere', async () => {
    writeTask(runDir, [{ id: 'scenario-01' }])
    await expect(assertRunV2Manifest(runDir, { unitId: 'scenario-01' })).resolves.toBeUndefined()
  })

  it('throws on a v2-shaped unitId with no manifest', async () => {
    await expect(assertRunV2Manifest(runDir, { unitId: V2_ID })).rejects.toMatchObject({ code: 'V2_MANIFEST_REQUIRED' })
  })

  // The finding-2 case: an object unit id can never be v2-shaped, so only the run signal
  // can protect an object commit.
  it("throws for a non-v2-shaped unitId when task.json's scenario ids are v2-shaped", async () => {
    writeTask(runDir, [{ id: V2_ID }])
    await expect(assertRunV2Manifest(runDir, { unitId: 'QA-Report-A' })).rejects.toMatchObject({ code: 'V2_MANIFEST_REQUIRED' })
  })

  it('throws for a non-v2-shaped unitId when only an on-disk scenario result id is v2-shaped', async () => {
    writeScenarioResult(runDir, V2_ID)
    await expect(assertRunV2Manifest(runDir, { unitId: 'QA-Report-A' })).rejects.toMatchObject({ code: 'V2_MANIFEST_REQUIRED' })
  })

  it('throws with no unitId at all (reconcileFromDisk\'s call shape)', async () => {
    await expect(assertRunV2Manifest(runDir, { scenarioIds: [V2_ID] })).rejects.toMatchObject({ code: 'V2_MANIFEST_REQUIRED' })
  })

  it('names the unit in the error hint when one was supplied', async () => {
    const err = await assertRunV2Manifest(runDir, { unitId: V2_ID }).catch((e) => e)
    expect(err.message).toContain(`unitId=${V2_ID}`)
  })

  it('throws when the manifest is present but corrupt JSON', async () => {
    writeManifest(runDir, '{ not json')
    await expect(assertRunV2Manifest(runDir, { unitId: V2_ID })).rejects.toMatchObject({ code: 'V2_MANIFEST_REQUIRED' })
  })

  // "missing, unreadable, or not a valid frozen v2 manifest" names three very
  // different remediations and the error used to pick none of them. The reader
  // knows which one it hit, and it is the last frame that does.
  it('says WHICH of the three it was — the read failure, named, in the message', async () => {
    writeManifest(runDir, '{ not json')
    const err = await assertRunV2Manifest(runDir, { unitId: V2_ID }).catch((e) => e)

    expect(err.message).toContain('not parsable JSON')
    expect(err.message).toContain('coverage_execution_manifest.json')
  })

  it('does not claim a read failure when the manifest is merely absent', async () => {
    const err = await assertRunV2Manifest(runDir, { unitId: V2_ID }).catch((e) => e)

    expect(err.code).toBe('V2_MANIFEST_REQUIRED')
    expect(err.message).not.toContain('could not be read')
  })

  // FAIL-CLOSED, which is the module's whole contract. A task.json that exists
  // and cannot be parsed is not evidence of a v1 run — it is the absence of
  // evidence either way, and reading it as "no v2 signal" waves the run past
  // the guard on exactly the runs whose state is already damaged.
  it('treats a present-but-unreadable task.json as a v2 signal rather than concluding v1', async () => {
    writeFileSync(join(runDir, 'task.json'), '{"scenarios": [{"id": "scen')
    const err = await assertRunV2Manifest(runDir, { unitId: 'QA-Report-A' }).catch((e) => e)

    expect(err.code).toBe('V2_MANIFEST_REQUIRED')
    expect(err.message).toContain('task.json')
  })

  it('still concludes v1 when task.json is simply absent', async () => {
    await expect(assertRunV2Manifest(runDir, { unitId: 'QA-Report-A' })).resolves.toBeUndefined()
  })

  it('throws when the manifest is structurally invalid (empty execution_units)', async () => {
    writeManifest(runDir, { coverage_contract_version: 2, execution_units: [] })
    await expect(assertRunV2Manifest(runDir, { unitId: V2_ID })).rejects.toMatchObject({ code: 'V2_MANIFEST_REQUIRED' })
  })

  it('passes once a valid frozen manifest is present', async () => {
    writeTask(runDir, [{ id: V2_ID }])
    writeManifest(runDir, VALID_MANIFEST)
    await expect(assertRunV2Manifest(runDir, { unitId: 'QA-Report-A' })).resolves.toBeUndefined()
  })

  // Caller-supplied ids are the ONLY run input when present — reconciler.mjs passes the
  // ids it already listed, and must not pay for a second read of the same run state.
  it('trusts caller-supplied scenarioIds over what is on disk', async () => {
    writeTask(runDir, [{ id: V2_ID }])
    await expect(assertRunV2Manifest(runDir, { scenarioIds: ['scenario-01'] })).resolves.toBeUndefined()
  })
})
