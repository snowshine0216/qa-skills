import { describe, it, expect } from 'vitest'
import { renderUsersJs } from '../../lib/author/renderUsersJs.mjs'

const EXPECTED_HIDDEN = [
  'export const ineligibleUser = {',
  "  username: 'hidden',",
  '};',
  '',
].join('\n')

const importSource = (source) =>
  import(`data:text/javascript;charset=utf-8,${encodeURIComponent(source)}`)

describe('renderUsersJs with ineligible rows', () => {
  it('emits only ineligibleUser.username from the first-wins name', async () => {
    const source = renderUsersJs({
      username: 'hidden',
      selectedTcs: [{ user: 'ineligible' }],
    })
    expect(source).toBe(EXPECTED_HIDDEN)
    expect(source).not.toMatch(/\bpassword\b/)
    expect(source).not.toMatch(/\bid\b/)
    expect(source).not.toMatch(/\beligibleUser\b/)

    const mod = await importSource(source)
    expect(Object.keys(mod)).toEqual(['ineligibleUser'])
    expect(mod.ineligibleUser).toEqual({ username: 'hidden' })
    expect(mod.ineligibleUser).not.toHaveProperty('password')
    expect(mod.ineligibleUser).not.toHaveProperty('id')
  })

  it('treats hasIneligibleUser as an include signal without Selected TCs', () => {
    expect(renderUsersJs({ username: 'hidden', hasIneligibleUser: true })).toBe(
      EXPECTED_HIDDEN,
    )
  })

  it('treats includeIneligible as an include signal without Selected TCs', () => {
    expect(renderUsersJs({ username: 'hidden', includeIneligible: true })).toBe(
      EXPECTED_HIDDEN,
    )
  })
})

describe('renderUsersJs without ineligible rows', () => {
  it('returns null when every Selected TC is eligible', () => {
    expect(
      renderUsersJs({
        username: 'hidden',
        selectedTcs: [{ user: 'eligible' }, { user: 'eligible' }],
      }),
    ).toBeNull()
  })

  it('returns null when there are no rows and no include flag', () => {
    expect(renderUsersJs({ username: 'hidden' })).toBeNull()
    expect(renderUsersJs({ username: 'hidden', selectedTcs: [] })).toBeNull()
    expect(renderUsersJs({ username: 'hidden', hasIneligibleUser: false })).toBeNull()
  })
})

describe('renderUsersJs escaping', () => {
  it('escapes a quote in the username so the file is valid JS', async () => {
    const source = renderUsersJs({
      username: "hid'den",
      selectedTcs: [{ user: 'ineligible' }],
    })
    expect(source).toContain("username: 'hid\\'den'")
    expect(source).not.toMatch(/\bpassword\b/)
    const mod = await importSource(source)
    expect(mod.ineligibleUser.username).toBe("hid'den")
  })
})

describe('renderUsersJs immutability', () => {
  it('does not mutate selectedTCs', () => {
    const selectedTcs = [{ user: 'ineligible' }]
    const before = JSON.stringify(selectedTcs)
    renderUsersJs({ username: 'hidden', selectedTcs })
    expect(JSON.stringify(selectedTcs)).toBe(before)
  })
})
