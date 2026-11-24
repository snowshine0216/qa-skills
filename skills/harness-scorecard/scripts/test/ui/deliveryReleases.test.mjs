// @vitest-environment jsdom
// The Releases panel at the top of the Feature delivery tab (SPEC-feature-delivery §3.1, §10 criterion 7):
// one line per tracked release with its date, state and last sync; Sync now, Remove and Add only when
// this viewer may write; the server's refusals in plain English. Pure HTML rendered into jsdom.
import { afterEach, describe, expect, it } from 'vitest'
import { functionPanel } from '../../../ui/js/render/fnPanel.js'
import { releaseOutcome, releasesPanel } from '../../../ui/js/render/deliveryReleases.js'

const LINES = [
  { release: '27.1', releaseDate: null, state: 'never synced', lastSync: null },
  {
    release: '26.12', releaseDate: '2026-12-15', state: 'live',
    lastSync: { at: '2026-11-24T08:00:00.000Z', status: 'partial', features: 50, erStories: 6, defects: 31, prs: 1, warnings: 2, error: null },
  },
  {
    release: '26.9', releaseDate: '2026-09-15', state: 'frozen',
    lastSync: { at: '2026-11-20T08:00:00.000Z', status: 'error', features: null, erStories: null, defects: null, prs: null, warnings: 0, error: 'AUTH' },
  },
]
const mount = (html) => { document.body.innerHTML = html; return document.body }
const text = (el) => el.textContent.replace(/\s+/g, ' ').trim()

afterEach(() => { document.body.innerHTML = '' })

describe('releasesPanel (jsdom)', () => {
  it('writable: one line per release with Sync now and Remove, plus the Add box', () => {
    const body = mount(releasesPanel(LINES, { readOnly: false }))
    const lines = [...body.querySelectorAll('[data-release-line]')]
    expect(lines.map((l) => l.dataset.releaseLine)).toEqual(['27.1', '26.12', '26.9'])
    expect([...body.querySelectorAll('[data-release-sync]')].map((b) => [b.dataset.releaseSync, b.textContent])).toEqual([['27.1', 'Sync now'], ['26.12', 'Sync now'], ['26.9', 'Sync now']])
    expect([...body.querySelectorAll('[data-release-remove]')].map((b) => b.textContent)).toEqual(['Remove', 'Remove', 'Remove'])
    const form = body.querySelector('form[data-release-add]')
    expect(form.querySelector('label').textContent).toBe('Add a release')
    expect(form.querySelector('input').getAttribute('id')).toBe(form.querySelector('label').getAttribute('for'))
    expect(form.querySelector('button[type="submit"]').textContent).toBe('Add')
    expect(body.querySelector('[data-releases-status]').getAttribute('role')).toBe('status')
  })

  it('read-only: the same lines, no button and no box', () => {
    const body = mount(releasesPanel(LINES, { readOnly: true }))
    expect(body.querySelectorAll('[data-release-line]')).toHaveLength(3)
    expect(body.querySelectorAll('button')).toHaveLength(0)
    expect(body.querySelector('form, input')).toBeNull()
  })

  it('each line says its date, state and last sync result', () => {
    const [never, live, frozen] = [...mount(releasesPanel(LINES, { readOnly: true })).querySelectorAll('[data-release-line]')].map(text)
    expect(never).toContain('27.1')
    expect(never).toContain('Release date unknown')
    expect(never).toContain('never synced')
    expect(never).toContain('Not synced yet')
    expect(live).toContain('Release date 2026-12-15')
    expect(live).toContain('live')
    expect(live).toContain('Last sync 2026-11-24 08:00 UTC · partial · 50 features · 6 ER stories · 31 defects · 1 PR · 2 warnings')
    expect(frozen).toContain('frozen')
    expect(frozen).toContain('Last sync 2026-11-20 08:00 UTC failed (AUTH)')
  })

  it('no tracked release says so, and still offers Add when writable', () => {
    const body = mount(releasesPanel([], { readOnly: false }))
    expect(text(body)).toContain('No release is tracked.')
    expect(body.querySelector('form[data-release-add]')).not.toBeNull()
  })
})

describe('the panel in the tab', () => {
  const fn = { id: 'feature-delivery', name: 'Feature delivery', metrics: [] }
  const delivery = { release: null, releases: [], releasePanel: [], metrics: [], features: [] }

  it('sits above everything else; buttons only when /api/access says writable', () => {
    const writable = mount(functionPanel(fn, { delivery: { ...delivery, releases: ['26.12'], releasePanel: [LINES[1]] }, access: { readOnly: false } }))
    expect(writable.firstElementChild.matches('[data-releases-panel]')).toBe(true)
    expect(writable.querySelector('[data-release-sync="26.12"]')).not.toBeNull()
    const readOnly = mount(functionPanel(fn, { delivery: { ...delivery, releasePanel: [LINES[1]] }, access: { readOnly: true } }))
    expect(readOnly.querySelector('[data-release-line="26.12"]')).not.toBeNull()
    expect(readOnly.querySelector('[data-release-sync], form[data-release-add]')).toBeNull()
  })

  it('with no access answer the panel is read-only', () => {
    expect(mount(functionPanel(fn, { delivery })).querySelector('form[data-release-add]')).toBeNull()
  })
})

describe('releaseOutcome: the server answer in plain English', () => {
  it.each([
    ['add', 422, { error: 'NO_FEATURES', release: '27.3' }, '27.3', 'No features for 27.3. Nothing was stored.'],
    ['add', 400, { error: 'BAD_RELEASE' }, '27.x', '“27.x” is not a release name. Use a name like 26.12 or 27.1.'],
    ['add', 409, { error: 'ALREADY_TRACKED' }, '26.12', '26.12 is already tracked.'],
    ['add', 502, { error: 'JIRA_UNREACHABLE', code: 'NETWORK' }, '27.1', 'Jira could not be reached (NETWORK). Nothing was stored.'],
    ['sync', 409, { exitCode: 1, error: 'COLLECT_RUNNING' }, '26.12', 'A collect is already running. Try again when it finishes.'],
    ['sync', 403, { error: 'READ_ONLY' }, '26.12', 'This page is read-only here. Releases change only on the machine that runs the scorecard.'],
    ['sync', 500, { exitCode: 2, error: 'ENVIRONMENT' }, '26.12', 'The sync of 26.12 failed (ENVIRONMENT).'],
    ['remove', 409, { error: 'NOT_TRACKED' }, '27.1', '27.1 is not tracked.'],
  ])('%s %i %j', (kind, status, body, release, expected) => {
    expect(releaseOutcome(kind, status, body, release)).toEqual({ ok: false, reload: false, text: expected })
  })

  it('a success reloads the tab and says what happened', () => {
    expect(releaseOutcome('sync', 200, { exitCode: 0 }, '26.12')).toEqual({ ok: true, reload: true, text: 'Synced 26.12.' })
    expect(releaseOutcome('remove', 200, { removed: '26.12' }, '26.12')).toEqual({ ok: true, reload: true, text: 'Stopped tracking 26.12. Its rows stay in the ledger.' })
    expect(releaseOutcome('add', 200, { added: '27.1', sync: { exitCode: 0 } }, '27.1')).toEqual({ ok: true, reload: true, text: 'Added 27.1 and synced it.' })
    expect(releaseOutcome('add', 200, { added: '27.1', sync: { exitCode: 1, error: 'COLLECT_RUNNING' } }, '27.1')).toEqual({
      ok: true, reload: true, text: 'Added 27.1. A collect is already running, so it is not synced yet: use Sync now later.',
    })
    expect(releaseOutcome('add', 200, { added: '27.1', sync: { exitCode: 2, error: 'ENVIRONMENT' } }, '27.1').text).toBe('Added 27.1, but the sync failed (ENVIRONMENT).')
  })
})
