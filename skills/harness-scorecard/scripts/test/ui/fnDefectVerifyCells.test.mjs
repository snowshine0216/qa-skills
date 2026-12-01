// @vitest-environment jsdom
// Defect verify cells: Last verified in Asia/Shanghai, and a clipped cell whose full text is its tooltip.
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { clipCell, lastVerified, shanghaiTime } from '../../../ui/js/render/fnDefectVerifyCells.js'

const cell = (html) => {
  const tr = document.createElement('tr')
  tr.innerHTML = html
  return tr.firstElementChild
}

describe('lastVerified', () => {
  it('shows the run start in Asia/Shanghai, keeps the ISO time in datetime', () => {
    expect(shanghaiTime('2026-11-25T17:30:00Z')).toBe('2026-11-26 01:30')
    const td = cell(lastVerified({ latestAt: '2026-11-25T01:00:00Z', latestDate: '2026-11-25' }))
    expect(td.textContent).toBe('2026-11-25 09:00')
    expect(td.querySelector('time').getAttribute('datetime')).toBe('2026-11-25T01:00:00Z')
  })
  it('falls back to the run day, then not recorded', () => {
    expect(cell(lastVerified({ latestAt: null, latestDate: '2026-11-25' })).textContent).toBe('2026-11-25')
    expect(cell(lastVerified({ latestAt: null, latestDate: null })).textContent).toBe('not recorded')
  })
})

describe('clipCell', () => {
  it('carries the full text as its tooltip and is focusable', () => {
    const text = 'unblock: needs a <b>fixture</b> & data'
    const td = cell(clipCell(text))
    expect(td.textContent).toBe(text)
    expect(td.title).toBe(text)
    expect(td.tabIndex).toBe(0)
    expect(td.classList.contains('dv-clip')).toBe(true)
  })
  it('a reason already cut when recorded says where the full text is', () => {
    expect(cell(clipCell('unblock: The fix is in…')).title).toContain('cut when the run was recorded')
  })
  it('.dv-clip ends in an ellipsis on one line', () => {
    const css = readFileSync(resolve(import.meta.dirname, '../../../ui/styles/defectVerify.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
    const rule = css.match(/\.dv-clip\s*\{([^}]*)\}/)?.[1] ?? ''
    expect(rule).toMatch(/text-overflow:\s*ellipsis/)
    expect(rule).toMatch(/white-space:\s*nowrap/)
    expect(rule).toMatch(/max-width/)
  })
})
