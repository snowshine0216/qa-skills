import { mkdir, mkdtemp, rm, unlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { createGoldenPlanCatalog } from '../lib/goldenPlanCatalog.mjs'

const roots = []
const components = [
  'case.json', 'source-manifest.json', 'source-hierarchy.json', 'coverage-obligations.json',
  'glossary-expansions.json', 'adjudication.json', 'reference-plan.md',
]

const setup = async ({ previewLimit = 512 } = {}) => {
  const root = await mkdtemp(join(tmpdir(), 'golden-plan-catalog-'))
  roots.push(root)
  const manifestPath = join(root, 'golden-plans.json')
  await mkdir(join(root, 'candidates', 'BCVE-6124'), { recursive: true })
  await writeFile(manifestPath, JSON.stringify({
    schema_version: 2,
    source_snapshot_id: 'sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
    cases: [
      { case_id: 'BCVE-6124', path: 'candidates/BCVE-6124', status: 'candidate', source_kind: 'xmindmark' },
      { case_id: 'BCVE-9999', path: 'candidates/BCVE-9999', status: 'approved', source_kind: 'xmindmark' },
    ],
    skips: [{ case_id: 'BCIN-8038', page_id: '6506250359', status: 'skipped', skip_reason: 'no-xmind-source' }],
  }))
  await Promise.all([
    writeFile(join(root, 'candidates', 'BCVE-6124', 'case.json'), '{"case_id":"BCVE-6124"}\n'),
    writeFile(join(root, 'candidates', 'BCVE-6124', 'source-manifest.json'), JSON.stringify({
      page_id: '6252429596', source_snapshot_id: 'sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
      roots: [{ attachment_id: 'att-1', attachment_version: 2, title: 'Map test plan.xmind', path: 'sources/map.xmind' }],
    })),
    writeFile(join(root, 'candidates', 'BCVE-6124', 'source-hierarchy.json'), '{"nodes":[]}\n'),
    writeFile(join(root, 'candidates', 'BCVE-6124', 'coverage-obligations.json'), '{"leaves":[]}\n'),
    writeFile(join(root, 'candidates', 'BCVE-6124', 'glossary-expansions.json'), '{"matches":[]}\n'),
    writeFile(join(root, 'candidates', 'BCVE-6124', 'adjudication.json'), '{"status":"pending"}\n'),
    writeFile(join(root, 'candidates', 'BCVE-6124', 'reference-plan.md'), '# Reference plan\n'),
  ])
  return {
    root, manifestPath,
    componentPath: name => join(root, 'candidates', 'BCVE-6124', name),
    catalog: createGoldenPlanCatalog({ manifestPath, repoRoot: root, previewLimit }),
  }
}

afterEach(() => Promise.all(roots.splice(0).map(root => rm(root, { recursive: true, force: true }))))

describe('Golden Plan catalog', () => {
  it('lists every manifest case separately from skipped sources', async () => {
    const { catalog } = await setup()

    await expect(catalog.list()).resolves.toEqual({
      cases: [
        expect.objectContaining({ case_id: 'BCVE-6124', status: 'candidate' }),
        expect.objectContaining({ case_id: 'BCVE-9999', status: 'approved' }),
      ],
      skips: [{ case_id: 'BCIN-8038', page_id: '6506250359', status: 'skipped', skip_reason: 'no-xmind-source' }],
      comparison: { state: 'unavailable' },
    })
  })

  it('returns deterministic origin and fixed backtest-only purpose with ordered components', async () => {
    const { catalog } = await setup()

    await expect(catalog.get('BCVE-6124')).resolves.toMatchObject({
      case: { case_id: 'BCVE-6124', path: 'candidates/BCVE-6124', status: 'candidate', source_kind: 'xmindmark' },
      origin: {
        manifest_path: 'candidates/BCVE-6124', source_kind: 'xmindmark',
        source_snapshot_id: 'sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
        page_id: '6252429596', jira_keys: ['BCVE-6124'],
        attachments: [{ attachment_id: 'att-1', attachment_version: 2, title: 'Map test plan.xmind', path: 'sources/map.xmind' }],
      },
      purpose: {
        used_for: 'Compare a QA plan generated during backtesting with the approved reference’s coverage, hierarchy, and traceability obligations.',
        not_used_for: 'Not a retrieval query, not part of Phase 0 or Phase 4.5, and not searchable live knowledge.',
      },
    })
    const result = await catalog.get('BCVE-6124')
    expect(result.components.map(component => component.name)).toEqual(components)
    expect(result.components.every(component => component.state === 'available')).toBe(true)
    expect(result.components.map(component => component.media_type)).toEqual([
      'application/json', 'application/json', 'application/json', 'application/json',
      'application/json', 'application/json', 'text/markdown',
    ])
    const json = result.components.find(component => component.name === 'case.json')
    expect(json).toEqual({
      state: 'available', name: 'case.json', media_type: 'application/json',
      digest: expect.stringMatching(/^sha256:[a-f0-9]{64}$/), total_bytes: 24,
      content: '{"case_id":"BCVE-6124"}\n', truncated: false,
      parse: { status: 'valid' }, reference_id: expect.stringMatching(/^ref:[a-f0-9]{24}$/),
    })
    expect(result.components.find(component => component.name === 'reference-plan.md')).toMatchObject({
      state: 'available', media_type: 'text/markdown', parse: { status: 'not-applicable' },
    })
    expect(Object.isFrozen(json)).toBe(true)
    expect(Object.isFrozen(json.parse)).toBe(true)
  })

  it('keeps a full-file digest while bounding previews and preserving raw malformed JSON', async () => {
    const { catalog, componentPath } = await setup({ previewLimit: 64 })
    await writeFile(componentPath('source-hierarchy.json'), '{bad-json-contents-and-a-long-tail')
    await writeFile(componentPath('reference-plan.md'), 'x'.repeat(100))

    const result = await catalog.get('BCVE-6124')
    const malformed = result.components.find(component => component.name === 'source-hierarchy.json')
    const reference = result.components.find(component => component.name === 'reference-plan.md')
    expect(malformed).toMatchObject({
      state: 'available', content: '{bad-json-contents-and-a-long-tail', truncated: false,
      parse: { status: 'invalid', error: expect.any(String) },
    })
    expect(malformed.digest).toMatch(/^sha256:[a-f0-9]{64}$/)
    expect(reference).toMatchObject({
      state: 'truncated', content: 'x'.repeat(64), truncated: true, total_bytes: 100,
      parse: { status: 'unavailable', reason: 'truncated' },
    })
    expect(reference.digest).toMatch(/^sha256:[a-f0-9]{64}$/)
  })

  it('reports a missing component without affecting readable siblings', async () => {
    const { catalog, componentPath } = await setup()
    await unlink(componentPath('coverage-obligations.json'))

    const result = await catalog.get('BCVE-6124')
    expect(result.components.find(component => component.name === 'coverage-obligations.json')).toEqual({
      state: 'missing', name: 'coverage-obligations.json', media_type: 'application/json',
      digest: null, total_bytes: null, content: null, truncated: false,
      parse: { status: 'unavailable', reason: 'missing' }, reference_id: null,
      error: 'Missing Golden Plan component "coverage-obligations.json"',
    })
    expect(result.components.find(component => component.name === 'case.json')).toMatchObject({
      state: 'available', content: '{"case_id":"BCVE-6124"}\n', truncated: false,
    })
  })

  it('keeps readable siblings available when an oversized source manifest is truncated', async () => {
    const { catalog, componentPath } = await setup({ previewLimit: 64 })
    await writeFile(componentPath('source-manifest.json'), JSON.stringify({
      page_id: '6252429596', roots: [], padding: 'x'.repeat(600 * 1024),
    }))

    const result = await catalog.get('BCVE-6124')
    expect(result.origin).toMatchObject({ page_id: null, source_snapshot_id: null, attachments: [] })
    expect(result.components.find(component => component.name === 'source-manifest.json')).toMatchObject({
      state: 'truncated', truncated: true,
    })
    expect(result.components.find(component => component.name === 'case.json')).toMatchObject({
      state: 'available', content: '{"case_id":"BCVE-6124"}\n',
    })
  })

  it('renders origin fields unavailable when a parseable source manifest has an invalid roots shape', async () => {
    const { catalog, componentPath } = await setup()
    await writeFile(componentPath('source-manifest.json'), JSON.stringify({ page_id: '6252429596', roots: {} }))

    const result = await catalog.get('BCVE-6124')
    expect(result.origin).toMatchObject({ page_id: null, source_snapshot_id: null, attachments: [] })
    expect(result.components.find(component => component.name === 'source-manifest.json')).toMatchObject({
      state: 'available', content: '{"page_id":"6252429596","roots":{}}',
    })
    expect(result.components.find(component => component.name === 'reference-plan.md')).toMatchObject({
      state: 'available', content: '# Reference plan\n',
    })
  })

  it('does not borrow an origin snapshot from the top-level manifest', async () => {
    const { catalog, componentPath } = await setup()
    await writeFile(componentPath('source-manifest.json'), JSON.stringify({
      page_id: '6252429596', roots: [],
    }))

    await expect(catalog.get('BCVE-6124')).resolves.toMatchObject({
      origin: { source_snapshot_id: null, page_id: '6252429596', attachments: [] },
    })
  })

  it('rejects an unknown Golden Plan case', async () => {
    const { catalog } = await setup()
    await expect(catalog.get('BCIN-8038')).rejects.toThrow('Unknown Golden Plan case "BCIN-8038"')
  })

  it('fails closed when required manifest collections are missing or the wrong type', async () => {
    const { catalog, manifestPath } = await setup()
    const invalid = [
      { schema_version: 2, skips: [] },
      { schema_version: 2, cases: [] },
      { schema_version: 2, cases: {}, skips: [] },
      { schema_version: 2, cases: [], skips: 'none' },
    ]

    for (const manifest of invalid) {
      await writeFile(manifestPath, JSON.stringify(manifest))
      await expect(catalog.list()).rejects.toThrow('Golden Plan manifest requires "cases" and "skips" arrays')
    }
  })

  it('accepts explicitly empty required manifest collections', async () => {
    const { catalog, manifestPath } = await setup()
    await writeFile(manifestPath, JSON.stringify({ schema_version: 2, cases: [], skips: [] }))

    await expect(catalog.list()).resolves.toEqual({
      cases: [], skips: [], comparison: { state: 'unavailable' },
    })
  })
})
