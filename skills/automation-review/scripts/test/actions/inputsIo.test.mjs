import { describe, expect, it } from 'vitest'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { slug } from '../../../../../lib/qa-review/index.mjs'
import { readActionInputs, readActionRegistries, resultPath } from '../../lib/actions/inputsIo.mjs'
import { approval, decidedCase } from '../handoff/fixtures.mjs'

const setup = () => {
  const dataRoot = mkdtempSync(join(tmpdir(), 'action-inputs-'))
  const runDir = join(dataRoot, 'output/automation-review/synth/2026-11-18')
  mkdirSync(join(dataRoot, 'output/automation-review/registry'), { recursive: true })
  mkdirSync(runDir, { recursive: true })
  return { dataRoot, runDir }
}

const write = (path, text) => {
  mkdirSync(join(path, '..'), { recursive: true })
  writeFileSync(path, text)
}

const kase = decidedCase()
const sibling = decidedCase({ tcId: 'TC1001_02' })

describe('readActionInputs (I/O edge)', () => {
  it('nothing on disk: empty registries, no results, no evidence', async () => {
    const { runDir, dataRoot } = setup()
    expect(await readActionInputs({ runDir, run: {}, cases: [kase], dataRoot })).toEqual({
      approvals: [], outcomes: [], results: { [kase.caseId]: { jira: null, fix: null } }, repro: {}, warnings: [], invalid: [],
    })
  })

  it('reads the approvals and outcomes registries of the data root', async () => {
    const { dataRoot, runDir } = setup()
    write(join(dataRoot, 'output/automation-review/registry/approvals.jsonl'), `${JSON.stringify(approval(kase.caseId, 'fix'))}\n`)
    const out = await readActionInputs({ runDir, run: {}, cases: [kase], dataRoot })
    expect(out.approvals.map((a) => a.for)).toEqual(['fix'])
    expect(out.outcomes).toEqual([])
  })

  it('an invalid registry is read as empty with a warning (the render goes on)', async () => {
    const { dataRoot, runDir } = setup()
    write(join(dataRoot, 'output/automation-review/registry/outcomes.jsonl'), 'not json\n')
    const out = await readActionInputs({ runDir, run: {}, cases: [kase], dataRoot })
    expect(out.outcomes).toEqual([])
    expect(out.warnings).toEqual([expect.stringMatching(/^outcomes\.jsonl unreadable/)])
    expect(out.invalid).toEqual([{ registry: 'outcomes', path: join(dataRoot, 'output/automation-review/registry/outcomes.jsonl'), errors: [expect.stringMatching(/^outcomes\.jsonl:L1: not JSON/)] }])
  })

  it('reads handoff/<jira|fix>/<slug>.result.json; an unreadable or unknown one is a failed attempt', async () => {
    const { runDir, dataRoot } = setup()
    expect(resultPath('fix', kase.caseId)).toBe(`handoff/fix/${slug(kase.caseId)}.result.json`)
    write(join(runDir, resultPath('jira', kase.caseId)), JSON.stringify({ status: 'failed', reason: 'jira down', at: '2026-11-18T07:00:00Z' }))
    write(join(runDir, resultPath('fix', kase.caseId)), '{ nope')
    write(join(runDir, resultPath('fix', sibling.caseId)), JSON.stringify({ status: 'merged', at: '2026-11-18T07:00:00Z' }))
    const { results } = await readActionInputs({ runDir, run: {}, cases: [kase, sibling], dataRoot })
    expect(results[kase.caseId]).toEqual({
      jira: { status: 'failed', reason: 'jira down', at: '2026-11-18T07:00:00Z' },
      fix: { status: 'failed', reason: `unreadable result file ${resultPath('fix', kase.caseId)}`, at: null },
    })
    expect(results[sibling.caseId].fix).toEqual({ status: 'failed', reason: `unreadable result file ${resultPath('fix', sibling.caseId)} (status merged)`, at: null })
  })

  it('trims a result reason and drops a blank one (the summary validator refuses blank reasons)', async () => {
    const { runDir, dataRoot } = setup()
    write(join(runDir, resultPath('jira', kase.caseId)), JSON.stringify({ status: 'failed', reason: ' ', at: '2026-11-18T07:00:00Z' }))
    write(join(runDir, resultPath('fix', kase.caseId)), JSON.stringify({ status: 'failed', reason: '  local run red \n', at: '2026-11-18T07:00:00Z' }))
    const { results } = await readActionInputs({ runDir, run: {}, cases: [kase], dataRoot })
    expect(results[kase.caseId]).toEqual({ jira: { status: 'failed', at: '2026-11-18T07:00:00Z' }, fix: { status: 'failed', reason: 'local run red', at: '2026-11-18T07:00:00Z' } })
  })

  it('maps each hand result\'s REPRO.md (when present) to the representative and its siblings by caseKey', async () => {
    const { runDir, dataRoot } = setup()
    write(join(runDir, 'hand/rep-slug/REPRO.md'), '# steps')
    const run = { hand: { results: [
      { caseId: kase.caseId, slug: 'rep-slug', siblings: [{ caseId: sibling.caseId, tcId: 'TC1001_02' }] },
      { caseId: 'synth:2026-11-18:wdio-jenkins:Other:TC9', slug: 'no-repro', siblings: [] },
    ] } }
    const { repro } = await readActionInputs({ runDir, run, cases: [kase], dataRoot })
    expect(repro).toEqual({ [kase.caseKey]: 'hand/rep-slug/REPRO.md', [sibling.caseKey]: 'hand/rep-slug/REPRO.md' })
  })
})

// Checkpoint F O3: a caller that reads many runs passes the registries it read once; nothing is read again.
describe('readActionInputs with registries already read', () => {
  it('uses the given registries and never reads the data root ones', async () => {
    const { dataRoot, runDir } = setup()
    write(join(dataRoot, 'output/automation-review/registry/approvals.jsonl'), 'garbage\n')
    const registries = { approvals: [approval(kase.caseId, 'jira')], outcomes: [], warnings: [], invalid: [] }
    const out = await readActionInputs({ runDir, run: {}, cases: [kase], dataRoot, registries })
    expect(out.invalid).toEqual([])
    expect(out.approvals.map((a) => a.for)).toEqual(['jira'])
  })

  it('readActionRegistries reads both once and names an unreadable one', async () => {
    const { dataRoot } = setup()
    write(join(dataRoot, 'output/automation-review/registry/approvals.jsonl'), 'garbage\n')
    const out = await readActionRegistries(dataRoot)
    expect(out.approvals).toEqual([])
    expect(out.invalid.map((i) => i.registry)).toEqual(['approvals'])
  })
})
