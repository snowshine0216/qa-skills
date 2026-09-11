import { afterEach, describe, expect, it } from 'vitest'
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { main } from '../../cli.mjs'
import { introductionStampPath } from '../../lib/introduction/schema.mjs'
import { writeRecord } from '../../lib/record/persist.mjs'
import { writeCurrent } from '../../lib/refresh/pointer.mjs'
import { snapshotDir } from '../../lib/refresh/store.mjs'
import { trendsRecord } from '../projection/fixtures/record.mjs'

const FIXTURE = join(dirname(fileURLToPath(import.meta.url)), '../source/fixtures/population.json')
const SNAPSHOT_ID = 'snap-intro-cli-1'
const RELEASE = '25.12'
const KEY = 'BCFR-C001'
const FEATURE = 'FEAT-1'
const GIST = 'Coverage missed the export filter.'

const dirs = []
const tempRoot = () => {
  const dir = mkdtempSync(join(tmpdir(), 'cdt-trends-cli-intro-'))
  dirs.push(dir)
  return dir
}

afterEach(() => {
  delete process.env.TEST_SPAWN_OUTPUT_MODE
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

const decemberRecord = (key) => trendsRecord({
  key,
  reportBuild: 'MicroStrategy ONE December 2025',
  rcaClass: 'missed-test',
  rcaGist: GIST,
})

const introductionDraftNames = (outputRoot) => {
  const dir = join(outputRoot, 'drafts', 'introductions')
  if (!existsSync(dir)) return []
  return readdirSync(dir).filter((name) => name.endsWith('.json')).toSorted()
}

async function plantPublished(outputRoot, keys = [KEY]) {
  await writeCurrent(outputRoot, {
    snapshotId: SNAPSHOT_ID,
    publishedAt: '2026-09-10T00:00:00.000Z',
    refreshStatus: 'published',
    fullRefreshComplete: true,
  })
  const publishedRoot = snapshotDir(outputRoot, SNAPSHOT_ID)
  await Promise.all(keys.map((key) => writeRecord(publishedRoot, decemberRecord(key))))
  await writeJsonAtomic(join(publishedRoot, 'cohorts', RELEASE, 'features.json'), {
    release: RELEASE,
    cohortId: 'jira-release-25.12',
    features: [
      { key: FEATURE, summary: 'One', release: RELEASE, defectKeys: [], outcome: 'unresolved' },
    ],
  })
  return publishedRoot
}

const capture = () => {
  const logs = []
  return {
    logs,
    io: {
      stdout: (text) => logs.push(text),
      stderr: (text) => logs.push(text),
    },
    text: () => logs.join(''),
  }
}

describe('introduction CLI', () => {
  it('tag-introductions prints SPAWN_MANIFEST and does not write drafts', async () => {
    const outputRoot = tempRoot()
    await plantPublished(outputRoot)
    const out = capture()
    const code = await main(
      [
        'tag-introductions',
        '--release',
        RELEASE,
        '--output-dir',
        outputRoot,
        '--jira-fixture',
        FIXTURE,
      ],
      out.io,
    )
    expect(code).toBe(0)
    expect(out.text()).toMatch(/^SPAWN_MANIFEST: .+\n$/)
    expect(introductionDraftNames(outputRoot)).toEqual([])
  })

  it('tag-introductions --resume without batch files exits 1', async () => {
    const outputRoot = tempRoot()
    await plantPublished(outputRoot)
    expect(await main(
      ['tag-introductions', '--release', RELEASE, '--output-dir', outputRoot],
      { stdout: () => {}, stderr: () => {} },
    )).toBe(0)
    const out = capture()
    const code = await main(
      ['tag-introductions', '--release', RELEASE, '--output-dir', outputRoot, '--resume'],
      out.io,
    )
    expect(code).toBe(1)
    expect(out.text()).toMatch(/missing introduction draft batch/)
    expect(introductionDraftNames(outputRoot)).toEqual([])
  })

  it('tag-introductions --resume materialize writes drafts and does not stamp', async () => {
    const outputRoot = tempRoot()
    const publishedRoot = await plantPublished(outputRoot)
    expect(await main(
      ['tag-introductions', '--release', RELEASE, '--output-dir', outputRoot],
      { stdout: () => {}, stderr: () => {} },
    )).toBe(0)
    process.env.TEST_SPAWN_OUTPUT_MODE = 'materialize'
    const out = capture()
    const code = await main(
      ['tag-introductions', '--release', RELEASE, '--output-dir', outputRoot, '--resume'],
      out.io,
    )
    expect(code).toBe(0)
    expect(out.text()).toBe('wrote 1 draft(s)\n')
    expect(introductionDraftNames(outputRoot)).toEqual([`${KEY}.json`])
    expect(existsSync(introductionStampPath(publishedRoot, RELEASE, KEY))).toBe(false)
    expect(existsSync(join(publishedRoot, 'cohorts', RELEASE, 'introductions'))).toBe(false)
  })

  it('accept-introduction stamps and prints accepted', async () => {
    const outputRoot = tempRoot()
    const publishedRoot = await plantPublished(outputRoot)
    const out = capture()
    const code = await main(
      [
        'accept-introduction',
        '--release',
        RELEASE,
        '--key',
        KEY,
        '--feature',
        FEATURE,
        '--gist',
        GIST,
        '--output-dir',
        outputRoot,
        '--jira-fixture',
        FIXTURE,
      ],
      out.io,
    )
    expect(code).toBe(0)
    expect(out.text()).toBe(`accepted introduction for ${KEY} → ${FEATURE}\n`)
    expect(existsSync(introductionStampPath(publishedRoot, RELEASE, KEY))).toBe(true)
    expect(JSON.parse(readFileSync(introductionStampPath(publishedRoot, RELEASE, KEY), 'utf8')))
      .toMatchObject({
        key: KEY,
        release: RELEASE,
        introducedByFeature: FEATURE,
        decision: 'in-cohort',
        gist: GIST,
      })
  })

  it('accept-introduction without --feature exits 2', async () => {
    const out = capture()
    const code = await main(
      [
        'accept-introduction',
        '--release',
        RELEASE,
        '--key',
        KEY,
        '--output-dir',
        tempRoot(),
      ],
      out.io,
    )
    expect(code).toBe(2)
  })

  it('accept-introduction without --release exits 2', async () => {
    const out = capture()
    const code = await main(
      [
        'accept-introduction',
        '--key',
        KEY,
        '--feature',
        FEATURE,
        '--output-dir',
        tempRoot(),
      ],
      out.io,
    )
    expect(code).toBe(2)
  })
})
