import { beforeEach, describe, expect, it, vi } from 'vitest'

const listChildren = vi.fn()
const resolveConfluenceReadConfig = vi.fn()
const releaseTargets = vi.hoisted(() => ({
  selectReleaseFolders: vi.fn(),
}))

vi.mock('../../../../../lib/confluence/read-client.mjs', () => ({
  listChildren: (...args) => listChildren(...args),
  listAttachments: vi.fn(),
  downloadAttachment: vi.fn(),
  exportPageMarkdown: vi.fn(),
}))

vi.mock('../../../../../lib/confluence/read-config.mjs', () => ({
  resolveConfluenceReadConfig: (...args) => resolveConfluenceReadConfig(...args),
}))

vi.mock('../../lib/confluence-sync/releaseTargets.mjs', () => releaseTargets)

const { createLiveAdapter } = await import('../../lib/confluence-sync/sourceAdapters.mjs')

const releaseFolderPattern = '^(\\d{2})[._](\\d{2})$'

describe('createLiveAdapter', () => {
  beforeEach(() => {
    listChildren.mockReset()
    resolveConfluenceReadConfig.mockReset()
    releaseTargets.selectReleaseFolders.mockReset()
  })

  it('lists one configured root and returns all matching release folders across paginated root children', async () => {
    resolveConfluenceReadConfig.mockReturnValue({ site: 'configured' })
    listChildren
      .mockResolvedValueOnce({
        rows: [
          { id: '11', title: '26.07' },
          { id: '12', title: 'Notes' },
        ],
        nextStart: 2,
      })
      .mockResolvedValueOnce({
        rows: [
          { id: '13', title: '26.08' },
          { id: '14', title: '26.09' },
        ],
        nextStart: null,
      })
    releaseTargets.selectReleaseFolders.mockReturnValue({
      folders: [
        { page_id: '11', title: '26.07', release_key: '26.07' },
        { page_id: '13', title: '26.08', release_key: '26.08' },
        { page_id: '14', title: '26.09', release_key: '26.09' },
      ],
      diagnostics: [],
    })

    const adapter = createLiveAdapter({
      source: { root_page_id: '999', release_folder_pattern: releaseFolderPattern },
      env: {},
      fetchImpl: vi.fn(),
    })

    await expect(adapter.listReleaseFolders()).resolves.toEqual({
      folders: [
        { page_id: '11', title: '26.07', release_key: '26.07' },
        { page_id: '13', title: '26.08', release_key: '26.08' },
        { page_id: '14', title: '26.09', release_key: '26.09' },
      ],
      diagnostics: [],
    })
    expect(listChildren).toHaveBeenCalledTimes(2)
    expect(listChildren).toHaveBeenNthCalledWith(1, expect.objectContaining({ pageId: '999', start: 0 }))
    expect(listChildren).toHaveBeenNthCalledWith(2, expect.objectContaining({ pageId: '999', start: 2 }))
    expect(releaseTargets.selectReleaseFolders).toHaveBeenCalledWith([
      { id: '11', title: '26.07' },
      { id: '12', title: 'Notes' },
      { id: '13', title: '26.08' },
      { id: '14', title: '26.09' },
    ], releaseFolderPattern)
  })

  it('returns empty release-folder diagnostics when the configured root has no matching folders', async () => {
    resolveConfluenceReadConfig.mockReturnValue({ site: 'configured' })
    listChildren.mockResolvedValueOnce({ rows: [{ id: '21', title: 'Notes' }], nextStart: null })
    releaseTargets.selectReleaseFolders.mockReturnValue({ folders: [], diagnostics: [] })

    const adapter = createLiveAdapter({
      source: { root_page_id: '999', release_folder_pattern: releaseFolderPattern },
      env: {},
      fetchImpl: vi.fn(),
    })

    await expect(adapter.listReleaseFolders()).resolves.toEqual({ folders: [], diagnostics: [] })
  })

  it('surfaces malformed release-folder diagnostics from the pure helper', async () => {
    resolveConfluenceReadConfig.mockReturnValue({ site: 'configured' })
    listChildren.mockResolvedValueOnce({
      rows: [{ id: '31', title: '26.8' }, { id: '32', title: '26.08' }],
      nextStart: null,
    })
    releaseTargets.selectReleaseFolders.mockReturnValue({
      folders: [],
      diagnostics: [{
        code: 'RELEASE_KEY_COLLISION',
        release_key: '26.08',
        page_ids: ['31', '32'],
        titles: ['26.8', '26.08'],
      }],
    })

    const adapter = createLiveAdapter({
      source: { root_page_id: '999', release_folder_pattern: releaseFolderPattern },
      env: {},
      fetchImpl: vi.fn(),
    })

    await expect(adapter.listReleaseFolders()).resolves.toEqual({
      folders: [],
      diagnostics: [{
        code: 'RELEASE_KEY_COLLISION',
        release_key: '26.08',
        page_ids: ['31', '32'],
        titles: ['26.8', '26.08'],
      }],
    })
  })

  it('fails closed when the configured root is inaccessible', async () => {
    resolveConfluenceReadConfig.mockReturnValue({ site: 'configured' })
    listChildren.mockRejectedValueOnce(new Error('403 forbidden'))

    const adapter = createLiveAdapter({
      source: { root_page_id: '999', release_folder_pattern: releaseFolderPattern },
      env: {},
      fetchImpl: vi.fn(),
    })

    await expect(adapter.listReleaseFolders()).rejects.toThrow('configured root "999" is not accessible')
    expect(releaseTargets.selectReleaseFolders).not.toHaveBeenCalled()
  })

  it.each([
    {
      name: 'root pagination failure',
      code: 'CONFLUENCE_ROOT_PAGINATION_FAILED',
      details: { cursor: 50, next_start: 50 },
    },
    {
      name: 'root auth failure',
      code: 'CONFLUENCE_AUTH_FAILED',
      details: { status: 401, operation: 'listChildren' },
    },
    {
      name: 'malformed root response',
      code: 'CONFLUENCE_RESPONSE_MALFORMED',
      details: { field: 'results', operation: 'listChildren' },
    },
  ])('preserves typed details for $name while failing closed', async ({ code, details }) => {
    resolveConfluenceReadConfig.mockReturnValue({ site: 'configured' })
    const rootFailure = Object.assign(new Error(`${code} detail`), { code, details })
    listChildren.mockRejectedValueOnce(rootFailure)

    const adapter = createLiveAdapter({
      source: { root_page_id: '999', release_folder_pattern: releaseFolderPattern },
      env: {},
      fetchImpl: vi.fn(),
    })

    await expect(adapter.listReleaseFolders()).rejects.toMatchObject({
      code,
      details: expect.objectContaining({ ...details, root_page_id: '999', operation: 'listChildren' }),
      cause: rootFailure,
    })
    expect(releaseTargets.selectReleaseFolders).not.toHaveBeenCalled()
  })

  it('fails closed with the selector collision diagnostic for explicit releases', async () => {
    resolveConfluenceReadConfig.mockReturnValue({ site: 'configured' })
    listChildren.mockResolvedValueOnce({
      rows: [{ id: '51', title: '26.8' }, { id: '52', title: '26.08' }],
      nextStart: null,
    })
    const collision = {
      code: 'RELEASE_KEY_COLLISION',
      release_key: '26.08',
      page_ids: ['51', '52'],
      titles: ['26.8', '26.08'],
    }
    releaseTargets.selectReleaseFolders.mockReturnValue({ folders: [], diagnostics: [collision] })

    const adapter = createLiveAdapter({
      source: { root_page_id: '999', release_folder_pattern: releaseFolderPattern },
      env: {},
      fetchImpl: vi.fn(),
    })

    await expect(adapter.listPages('26.08')).rejects.toMatchObject({
      code: 'RELEASE_KEY_COLLISION',
      details: collision,
    })
    expect(listChildren).toHaveBeenCalledTimes(1)
  })

  it('keeps configured roots isolated across concurrent live adapters', async () => {
    resolveConfluenceReadConfig.mockReturnValue({ site: 'configured' })
    listChildren.mockImplementation(async ({ pageId }) => ({
      rows: [{ id: `${pageId}-release`, title: '26.08' }],
      nextStart: null,
    }))
    releaseTargets.selectReleaseFolders.mockImplementation(children => ({
      folders: [{ page_id: children[0].id, title: children[0].title, release_key: '26.08' }],
      diagnostics: [],
    }))

    const first = createLiveAdapter({
      source: { root_page_id: 'root-a', release_folder_pattern: releaseFolderPattern },
      env: {},
      fetchImpl: vi.fn(),
    })
    const second = createLiveAdapter({
      source: { root_page_id: 'root-b', release_folder_pattern: releaseFolderPattern },
      env: {},
      fetchImpl: vi.fn(),
    })

    await expect(Promise.all([first.listReleaseFolders(), second.listReleaseFolders()])).resolves.toEqual([
      { folders: [{ page_id: 'root-a-release', title: '26.08', release_key: '26.08' }], diagnostics: [] },
      { folders: [{ page_id: 'root-b-release', title: '26.08', release_key: '26.08' }], diagnostics: [] },
    ])
    expect(listChildren).toHaveBeenCalledWith(expect.objectContaining({ pageId: 'root-a' }))
    expect(listChildren).toHaveBeenCalledWith(expect.objectContaining({ pageId: 'root-b' }))
  })

  it('keeps explicit listPages(release) behavior', async () => {
    resolveConfluenceReadConfig.mockReturnValue({ site: 'configured' })
    listChildren
      .mockResolvedValueOnce({ rows: [{ id: '41', title: '26.08' }], nextStart: null })
      .mockResolvedValueOnce({ rows: [{ id: '42', title: 'Child' }], nextStart: null })
    releaseTargets.selectReleaseFolders.mockReturnValue({
      folders: [{ page_id: '41', title: '26.08', release_key: '26.08' }],
      diagnostics: [],
    })

    const adapter = createLiveAdapter({
      source: { root_page_id: '999', release_folder_pattern: releaseFolderPattern },
      env: {},
      fetchImpl: vi.fn(),
    })

    await expect(adapter.listPages('26.08')).resolves.toEqual([
      { id: '41', title: '26.08' },
      { id: '42', title: 'Child' },
    ])
  })
})
