import { afterEach, describe, expect, it } from 'vitest'
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  INTRODUCTION_SCHEMA_VERSION,
  listIntroductionDrafts,
  readIntroductionDraft,
  writeIntroductionDraft,
} from '../../lib/introduction/draftSchema.mjs'

const dirs = []
const tempRoot = () => {
  const dir = mkdtempSync(join(tmpdir(), 'cdt-trends-introduction-draft-'))
  dirs.push(dir)
  return dir
}

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

const validDraft = (overrides = {}) => ({
  schemaVersion: INTRODUCTION_SCHEMA_VERSION,
  key: 'BCFR-1234',
  release: '25.12',
  introducedByFeature: 'BCIN-157',
  decision: 'in-cohort',
  gist: 'RCA gist plus why this Feature’s change matches.',
  source: null,
  ...overrides,
})

describe('writeIntroductionDraft', () => {
  it('writes drafts/introductions/<KEY>.json', async () => {
    const outputRoot = tempRoot()
    const path = await writeIntroductionDraft(outputRoot, validDraft())
    expect(path).toBe(join(outputRoot, 'drafts', 'introductions', 'BCFR-1234.json'))
    expect(existsSync(path)).toBe(true)
  })

  it('does not create overlay drafts/<KEY>.json', async () => {
    const outputRoot = tempRoot()
    await writeIntroductionDraft(outputRoot, validDraft({ key: 'BCFR-T001' }))
    expect(existsSync(join(outputRoot, 'drafts', 'BCFR-T001.json'))).toBe(false)
    expect(existsSync(join(outputRoot, 'drafts', 'introductions', 'BCFR-T001.json'))).toBe(true)
  })
})

describe('readIntroductionDraft', () => {
  it('returns the draft when present and null when missing', async () => {
    const outputRoot = tempRoot()
    expect(await readIntroductionDraft(outputRoot, 'BCFR-1234')).toBeNull()
    await writeIntroductionDraft(outputRoot, validDraft())
    expect(await readIntroductionDraft(outputRoot, 'BCFR-1234')).toEqual(validDraft())
  })

  it('normalizes omitted source to null', async () => {
    const outputRoot = tempRoot()
    const { source: _ignored, ...draft } = validDraft()
    await writeIntroductionDraft(outputRoot, draft)
    expect(await readIntroductionDraft(outputRoot, 'BCFR-1234')).toEqual({ ...draft, source: null })
    expect(draft).not.toHaveProperty('source')
  })
})

describe('listIntroductionDrafts', () => {
  it('returns an empty list when the drafts directory is missing', async () => {
    expect(await listIntroductionDrafts(tempRoot())).toEqual([])
  })

  it('skips invalid files and sorts valid drafts by key', async () => {
    const outputRoot = tempRoot()
    await writeIntroductionDraft(outputRoot, validDraft({ key: 'BCFR-T002' }))
    await writeIntroductionDraft(outputRoot, validDraft({ key: 'BCFR-T001' }))
    writeFileSync(join(outputRoot, 'drafts', 'introductions', 'broken.json'), '{not json')
    writeFileSync(
      join(outputRoot, 'drafts', 'introductions', 'invalid.json'),
      `${JSON.stringify({ key: 'BCFR-T003' }, null, 2)}\n`,
    )
    expect((await listIntroductionDrafts(outputRoot)).map((draft) => draft.key)).toEqual([
      'BCFR-T001',
      'BCFR-T002',
    ])
  })
})
