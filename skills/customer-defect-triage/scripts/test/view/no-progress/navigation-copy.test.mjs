import { JSDOM } from 'jsdom'
import { describe, expect, it, vi } from 'vitest'
import { handleGroupClick, handleGroupSearch, pinnedNoProgressQuery } from '../../../../static/no-progress-navigation.mjs'
import { copyJql } from '../../../../static/no-progress/clipboard.mjs'
import { applyNoProgressSearch } from '../../../../static/no-progress/search.mjs'
import { renderNoProgressGroups } from '../../../../static/no-progress-groups.mjs'
import { buildNoProgressView } from '../../../lib/view/noProgress.mjs'
import { createNoProgressSnapshot } from '../../../lib/snapshot/schema.mjs'
import { projection, row } from '../../snapshot/fixtures.mjs'

const query = { view: 'no-progress', groupBy: 'processor', snapshot: 'pin', processorQe: 'old', responsibleQe: 'wrong', page: '3', q: 'key & text' }
const setup = ({ clipboard, copied = true } = {}) => {
  const document = new JSDOM('<input id="search" value="preserved"><div data-jql-export><button data-copy-jql>Copy JQL</button><button data-show-query aria-controls="panel" aria-expanded="false">Source filter</button><div class="query-panel" id="panel" hidden><textarea readonly>source query</textarea></div><p role="status" data-copy-status></p></div>').window.document
  document.execCommand = vi.fn(() => copied)
  document.getElementById('search').focus()
  document.getElementById('search').setSelectionRange(1, 4)
  const dependencies = { document, navigator: { clipboard }, clipboardTimeoutMs: 5 }
  const event = { target: document.querySelector('button'), preventDefault: vi.fn() }
  return { document, event, dependencies }
}
const settle = async () => { await new Promise((r) => setTimeout(r, 10)) }

describe('source JQL clipboard boundary', () => {
  it('copies synchronously on HTTP without prompting a hanging API and preserves selection', async () => {
    const clipboard = { writeText: vi.fn(() => new Promise(() => {})) }
    const { document, event, dependencies } = setup({ clipboard })
    expect(handleGroupClick(event, query, vi.fn(), dependencies)).toBe(true)
    expect(document.execCommand).toHaveBeenCalledWith('copy')
    expect(clipboard.writeText).not.toHaveBeenCalled()
    expect(document.activeElement.id).toBe('search')
    expect(document.activeElement.selectionStart).toBe(1)
    expect(document.activeElement.selectionEnd).toBe(4)
    expect(document.querySelectorAll('textarea')).toHaveLength(1)
    await settle()
    expect(document.querySelector('[data-copy-status]').textContent).toBe('JQL copied.')
  })
  it('keeps the copy buffer outside layout without inline styles under CSP', async () => {
    const { document, event, dependencies } = setup()
    document.execCommand = () => {
      expect(document.querySelector('.np-copy-buffer').getAttribute('style')).toBeNull()
      expect(document.querySelector('.np-copy-buffer').getAttribute('aria-hidden')).toBe('true')
      return true
    }
    handleGroupClick(event, query, vi.fn(), dependencies)
    await settle()
    expect(document.querySelectorAll('textarea')).toHaveLength(1)
  })
  it('uses the API fallback after legacy copy fails', async () => {
    const clipboard = { writeText: vi.fn().mockResolvedValue(undefined) }
    const { document, event, dependencies } = setup({ clipboard, copied: false })
    handleGroupClick(event, query, vi.fn(), dependencies)
    await settle()
    expect(clipboard.writeText).toHaveBeenCalledWith('source query')
    expect(document.querySelector('[data-copy-status]').textContent).toBe('JQL copied.')
  })
  it.each([undefined, { writeText: () => Promise.reject(Error('blocked')) }, { writeText: () => { throw Error('denied') } }])
  ('truthfully opens the readonly manual filter when copying fails', async (clipboard) => {
    const { document, event, dependencies } = setup({ clipboard, copied: false })
    handleGroupClick(event, query, vi.fn(), dependencies)
    await settle()
    expect(document.querySelector('[data-copy-status]').textContent).toMatch(/Copy unavailable/i)
    expect(document.querySelector('[data-copy-status]').textContent).not.toMatch(/copied/i)
    expect(document.querySelector('.query-panel').hidden).toBe(false)
    expect(document.querySelector('[data-show-query]').getAttribute('aria-expanded')).toBe('true')
    expect(document.activeElement.id).toBe('search')
  })
  it('bounds a hanging permission fallback and tolerates a throwing legacy API', async () => {
    const { document, dependencies } = setup({ clipboard: { writeText: () => new Promise(() => {}) } })
    document.execCommand = () => { throw Error('blocked') }
    expect(await copyJql('source query', dependencies)).toBe(false)
  }, 1000)
})

describe('processor search and source panel', () => {
  const snapshotOf = () => createNoProgressSnapshot({ projection: projection([
    row('BCVE-1', { labels: ['yatong_Q1', 'yaoli_Q4'] }), row('BCVE-2'),
  ]) })
  it('toggles source filters without navigating or hiding issue details', () => {
    const view = buildNoProgressView(snapshotOf())
    const document = new JSDOM(renderNoProgressGroups(view, query)).window.document
    const button = document.querySelector('.qe-section [data-show-query]'), navigate = vi.fn()
    const keys = [...document.querySelectorAll('[data-row-key]')].map(node => node.dataset.rowKey)
    expect(handleGroupClick({ target: button, preventDefault() {} }, query, navigate, { document })).toBe(true)
    expect(button.getAttribute('aria-expanded')).toBe('true')
    expect(document.getElementById(button.getAttribute('aria-controls')).hidden).toBe(false)
    expect([...document.querySelectorAll('[data-row-key]')].map(node => node.dataset.rowKey)).toEqual(keys)
    expect(navigate).not.toHaveBeenCalled()
  })
  it('filters desktop/mobile rows once per membership, restoring every row on clear and keeping source filters unchanged', () => {
    const document = new JSDOM(renderNoProgressGroups(buildNoProgressView(snapshotOf()), {})).window.document
    const queries = [...document.querySelectorAll('textarea')].map(node => node.value)
    applyNoProgressSearch(document, 'BCVE-1')
    expect(document.querySelector('[data-search-status]').textContent).toContain('2 QE memberships across 1 matching unique issues')
    applyNoProgressSearch(document, 'missing')
    expect(document.querySelector('[data-empty]').hidden).toBe(false)
    applyNoProgressSearch(document, '')
    expect(document.querySelector('[data-search-status]').textContent).toContain('3 QE memberships across 2 unique issues')
    expect([...document.querySelectorAll('textarea')].map(node => node.value)).toEqual(queries)
  })
  it('retains URL query and snapshot state on search submit and pinning using injected FormData', () => {
    const document = new JSDOM(renderNoProgressGroups(buildNoProgressView(snapshotOf()), query)).window.document
    const form = document.querySelector('form'), navigate = vi.fn()
    form.elements.q.value = 'new search'
    handleGroupSearch({ target: form, preventDefault() {} }, query, navigate, { FormData: document.defaultView.FormData })
    const params = new URLSearchParams(navigate.mock.calls[0][0])
    expect(params.get('q')).toBe('new search')
    expect(params.get('snapshot')).toBe('pin')
    expect(params.has('page')).toBe(false)
    expect(pinnedNoProgressQuery({ ...query, snapshot: '' }, { snapshot: { id: 'new-pin' } })).toMatchObject({ snapshot: 'new-pin' })
  })
})
