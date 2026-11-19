import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { validateProfile, expandHome, isProfileId } from '../../lib/runstate/profile.mjs'

const PROFILES = join(dirname(fileURLToPath(import.meta.url)), '../../../profiles')
const load = (id) => JSON.parse(readFileSync(join(PROFILES, `${id}.json`), 'utf8'))

const set = (obj, path, value) => {
  const [head, ...rest] = path.split('.')
  if (rest.length === 0) return { ...obj, [head]: value }
  return { ...obj, [head]: set(obj[head] ?? {}, rest.join('.'), value) }
}

describe('committed profiles', () => {
  it.each(['afternoon', 'reporteditor'])('%s validates', (id) => {
    expect(validateProfile(load(id), id)).toEqual({ ok: true, errors: [] })
  })

  it('afternoon covers the three afternoon views at 13:30', () => {
    const p = load('afternoon')
    expect(p.sources.map((s) => s.name)).toEqual(['CustomAppWebTest', 'LibraryHome', 'SubscriptionWebTest'])
    expect(p.schedule.at).toBe('13:30')
  })

  it('reporteditor covers the ReportEditor view at 10:00 in plan-only mode', () => {
    const p = load('reporteditor')
    expect(p.sources).toEqual([{ kind: 'jenkins-view', name: 'ReportEditor' }])
    expect(p.schedule.at).toBe('10:00')
    expect(p.handoff.fix.mode).toBe('plan-only')
  })

  it.each(['afternoon', 'reporteditor'])('%s schedule is the weekday-cadence block { at } (the 48 h fields are gone)', (id) => {
    expect(Object.keys(load(id).schedule)).toEqual(['at'])
  })
})

describe('validateProfile rejects', () => {
  const base = load('reporteditor')
  it.each([
    ['id mismatch with the file', base, 'other', 'id'],
    ['unknown adapter', set(base, 'adapter', 'junit'), 'reporteditor', 'adapter'],
    ['invalid time zone', set(base, 'timeZone', 'Mars/Olympus'), 'reporteditor', 'timeZone'],
    ['empty ci label', set(base, 'ci', ''), 'reporteditor', 'ci'],
    ['non-http proxy', set(base, 'network.proxy', 'socks5://x:1'), 'reporteditor', 'network.proxy'],
    ['no sources', set(base, 'sources', []), 'reporteditor', 'sources'],
    ['a source of another kind', set(base, 'sources', [{ kind: 'gitlab', name: 'x' }]), 'reporteditor', 'sources[0].kind'],
    ['a specRoot escaping the repo', set(base, 'testRepo.specRoot', '../x'), 'reporteditor', 'testRepo.specRoot'],
    ['an empty branch', set(base, 'testRepo.branch', ''), 'reporteditor', 'testRepo.branch'],
    ['an unknown fix mode', set(base, 'handoff.fix.mode', 'yolo'), 'reporteditor', 'handoff.fix.mode'],
    ['a bad schedule time', set(base, 'schedule.at', '25:00'), 'reporteditor', 'schedule.at'],
    ['empty schedule days', set(base, 'schedule.days', []), 'reporteditor', 'schedule.days'],
    ['a repeated schedule day', set(base, 'schedule.days', ['mon', 'mon']), 'reporteditor', 'schedule.days'],
    ['an unknown schedule day', set(base, 'schedule.days', ['monday']), 'reporteditor', 'schedule.days'],
    ['the retired 48 h everyHours', set(base, 'schedule.everyHours', 48), 'reporteditor', 'schedule.everyHours'],
    ['the retired catchUpAfterHours', set(base, 'schedule.catchUpAfterHours', 40), 'reporteditor', 'schedule.catchUpAfterHours'],
    ['zero hand repeats', set(base, 'handCheck.repeats', 0), 'reporteditor', 'handCheck.repeats'],
    ['a non-boolean publish.copy', set(base, 'publish.copy', 'yes'), 'reporteditor', 'publish.copy'],
    ['an empty publish.dir', set(base, 'publish.dir', ' '), 'reporteditor', 'publish.dir'],
    ['a relative publish.dir', set(base, 'publish.dir', 'pub/html'), 'reporteditor', 'publish.dir'],
  ])('%s', (_, profile, id, path) => {
    const { ok, errors } = validateProfile(profile, id)
    expect(ok).toBe(false)
    expect(errors.some((e) => e.startsWith(`${path}:`))).toBe(true)
  })

  it('optional schedule days in week order are accepted', () => {
    expect(validateProfile(set(base, 'schedule.days', ['tue', 'thu']), 'reporteditor')).toEqual({ ok: true, errors: [] })
  })

  it('a non-object', () => {
    expect(validateProfile(null, 'x').ok).toBe(false)
  })
})

describe('isProfileId', () => {
  it('accepts lowercase ids and rejects path tricks', () => {
    expect(isProfileId('reporteditor')).toBe(true)
    expect(isProfileId('../etc/passwd')).toBe(false)
    expect(isProfileId('Report')).toBe(false)
    expect(isProfileId('')).toBe(false)
  })
})

describe('expandHome', () => {
  it('expands a leading ~ only', () => {
    expect(expandHome('~/Documents/Repository/web-dossier', '/Users/u')).toBe('/Users/u/Documents/Repository/web-dossier')
    expect(expandHome('~', '/Users/u')).toBe('/Users/u')
    expect(expandHome('/abs/~/x', '/Users/u')).toBe('/abs/~/x')
  })
})
