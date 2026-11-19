// A LAN viewer of `serve --public` sees a read-only page (owner 2026-11-18): a note, and no Refresh
// or answer controls. Pure note text plus the page wiring.
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { readOnlyNote } from '../../../ui/js/render/readOnly.js'

const read = (path) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8')

describe('readOnlyNote', () => {
  it('says why the controls are missing, only when read-only', () => {
    expect(readOnlyNote({ readOnly: true, public: true })).toBe('Read-only view. Refresh, answers to Needs your input and schedule changes are taken only on the machine that runs the scorecard.')
    expect(readOnlyNote({ readOnly: false, public: true })).toBe('')
    expect(readOnlyNote(null)).toBe('')
  })
})

describe('page wiring', () => {
  it('index.html has a hidden read-only note in the control bar', () => {
    expect(read('../../../ui/index.html')).toContain('<p id="read-only-note" class="read-only-note" role="note" hidden></p>')
  })
  it('read-only hides Refresh, the answer buttons, reasons, typed keys, the local start hint and the note controls', () => {
    const css = read('../../../ui/styles/components.css')
    expect(css).toMatch(/body\[data-read-only\] #refresh,\s*body\[data-read-only\] \.queue-answers,\s*body\[data-read-only\] \.queue-bulk,\s*body\[data-read-only\] \.queue-reason,\s*body\[data-read-only\] \.address,\s*body\[data-read-only\] \.units-note-button,\s*body\[data-read-only\] \.units-note-form \{ display: none; \}/)
  })
  it('main.js asks the server for access and applies it', () => {
    const main = read('../../../ui/js/main.js')
    expect(main).toContain('fetchAccess')
    expect(main).toContain('document.body.dataset.readOnly')
  })
})
