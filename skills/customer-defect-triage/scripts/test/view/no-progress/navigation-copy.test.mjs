import { JSDOM } from 'jsdom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { handleGroupClick, handleGroupSearch, pinnedNoProgressQuery } from '../../../../static/no-progress-navigation.mjs'
import { renderNoProgressGroups } from '../../../../static/no-progress-groups.mjs'

const query = { view: 'no-progress', groupBy: 'processor', snapshot: 'pin', processorQe: 'old', responsibleQe: 'wrong', page: '3', q: 'key & text' }
const setup = ({ clipboard, copied = true } = {}) => {
  const document = new JSDOM('<input id="search" value="preserved"><div data-jql-export><button data-copy-jql>Copy JQL</button><details><summary>Show JQL</summary><textarea readonly>key in ("BCVE-1")</textarea></details><p role="status" data-copy-status></p></div>').window.document
  document.execCommand = vi.fn(() => copied)
  document.getElementById('search').focus()
  document.getElementById('search').setSelectionRange(1, 4)
  vi.stubGlobal('document', document)
  vi.stubGlobal('navigator', { clipboard })
  const navigate = vi.fn()
  const event = { target: document.querySelector('button'), preventDefault: vi.fn() }
  return { document, navigate, event }
}
afterEach(() => vi.unstubAllGlobals())
const settle = async () => { await new Promise((r) => setTimeout(r, 0)) }

describe('JQL copy boundary', () => {
  it('copies synchronously on plain HTTP with clipboard absent and retains focus and selection', async () => {
    const { document, navigate, event } = setup()
    expect(handleGroupClick(event, query, navigate)).toBe(true)
    expect(document.execCommand).toHaveBeenCalledWith('copy')
    expect(document.activeElement.id).toBe('search')
    expect(document.activeElement.selectionStart).toBe(1)
    expect(document.activeElement.selectionEnd).toBe(4)
    expect(document.querySelectorAll('textarea')).toHaveLength(1)
    await settle()
    expect(document.querySelector('[data-copy-status]').textContent).toMatch(/JQL copied/i)
    expect(navigate).not.toHaveBeenCalled()
  })

  it('keeps the copy buffer outside layout without inline CSS under the page CSP', async () => {
    const { document, event } = setup()
    document.execCommand = vi.fn(() => {
      const buffer = document.querySelector('.np-copy-buffer')
      expect(buffer?.getAttribute('style')).toBeNull()
      expect(buffer?.getAttribute('aria-hidden')).toBe('true')
      return true
    })
    handleGroupClick(event, query, vi.fn())
    await settle()
    expect(document.querySelector('[data-copy-status]').textContent).toMatch(/JQL copied/i)
  })

  it('uses clipboard when synchronous copying is unavailable', async () => {
    const clipboard = { writeText: vi.fn().mockResolvedValue(undefined) }
    const { document, event } = setup({ clipboard, copied: false })
    handleGroupClick(event, query, vi.fn())
    await settle()
    expect(clipboard.writeText).toHaveBeenCalledWith('key in ("BCVE-1")')
    expect(document.querySelector('[data-copy-status]').textContent).toMatch(/JQL copied/i)
  })

  it.each([undefined, { writeText: () => Promise.reject(new Error('blocked')) }])('truthfully reveals selectable JQL when both copy paths fail', async (clipboard) => {
    const { document, event } = setup({ clipboard, copied: false })
    handleGroupClick(event, query, vi.fn())
    await settle()
    expect(document.querySelector('[data-copy-status]').textContent).toMatch(/Copy unavailable/i)
    expect(document.querySelector('[data-copy-status]').textContent).not.toMatch(/copied/i)
    expect(document.querySelector('details').open).toBe(true)
    expect(document.activeElement.id).toBe('search')
  })

  it('survives a throwing legacy clipboard API and reports secure clipboard rejection', async () => {
    const { document, event } = setup({ clipboard: { writeText: () => { throw Error('denied') } } })
    document.execCommand = () => { throw Error('blocked') }
    handleGroupClick(event, query, vi.fn())
    await settle()
    expect(document.querySelector('[data-copy-status]').textContent).toMatch(/Copy unavailable/i)
    expect(document.querySelectorAll('textarea')).toHaveLength(1)
  })
})

describe('processor group navigation', () => {
  it('uses processorQe for expansion and restores keyboard focus after navigation', async () => {
    const document = new JSDOM('<button data-group-owner="qe-1" data-owner-identity="qe-1">Expand</button>').window.document
    vi.stubGlobal('document', document)
    const navigate = vi.fn().mockResolvedValue(undefined)
    expect(handleGroupClick({ target: document.querySelector('button') }, query, navigate)).toBe(true)
    const params = new URLSearchParams(navigate.mock.calls[0][0])
    expect(params.get('processorQe')).toBe('qe-1')
    expect(params.has('responsibleQe')).toBe(false)
    expect(params.has('page')).toBe(false)
    expect(params.get('snapshot')).toBe('pin')
    expect(params.get('q')).toBe('key & text')
    await settle()
    expect(document.activeElement).toBe(document.querySelector('button'))
  })

  it('retains processor and snapshot state during search and pinning', () => {
    const document = new JSDOM(renderNoProgressGroups({ totalCount: 0, matchingCount: 0, groups: [], snapshot: { id: 'pin' }, groupBy: 'processor' }, query)).window.document
    vi.stubGlobal('FormData', document.defaultView.FormData)
    const form = document.querySelector('form')
    form.elements.q.value = 'new search'
    const navigate = vi.fn()
    handleGroupSearch({ target: form, preventDefault: vi.fn() }, query, navigate)
    const params = new URLSearchParams(navigate.mock.calls[0][0])
    expect(params.get('processorQe')).toBe('old')
    expect(params.get('q')).toBe('new search')
    expect(params.has('page')).toBe(false)
    expect(pinnedNoProgressQuery({ ...query, snapshot: '' }, { snapshot: { id: 'new-pin' } })).toMatchObject({ groupBy: 'processor', processorQe: 'old', snapshot: 'new-pin' })
  })
})
