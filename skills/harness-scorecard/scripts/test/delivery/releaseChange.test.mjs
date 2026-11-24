// A change to the tracked releases from the page or the CLI (SPEC-feature-delivery §3.1). Pure.
import { describe, expect, it } from 'vitest'
import { CHANGE_STATUS, featureCheckRefusal, releaseChangeLine, validateReleaseChange } from '../../lib/delivery/releaseChange.mjs'
import { trackedReleases } from '../../lib/delivery/releases.mjs'

const tracked = Object.freeze(['26.12'])

describe('validateReleaseChange', () => {
  it('accepts an add of an untracked release and a remove of a tracked one', () => {
    expect(validateReleaseChange({ action: 'add', release: '27.1' }, tracked)).toEqual({ ok: true })
    expect(validateReleaseChange({ action: 'remove', release: '26.12' }, tracked)).toEqual({ ok: true })
  })

  it.each([
    [null, 'BAD_ACTION'],
    [[], 'BAD_ACTION'],
    [{ action: 'drop', release: '27.1' }, 'BAD_ACTION'],
    [{ action: 'add' }, 'BAD_RELEASE'],
    [{ action: 'add', release: '27.1" OR 1=1' }, 'BAD_RELEASE'],
    [{ action: 'add', release: 27.1 }, 'BAD_RELEASE'],
    [{ action: 'add', release: '26.12' }, 'ALREADY_TRACKED'],
    [{ action: 'remove', release: '27.1' }, 'NOT_TRACKED'],
  ])('%j → %s', (request, error) => {
    expect(validateReleaseChange(request, tracked)).toEqual({ ok: false, error })
  })

  it('maps each refusal to its HTTP status', () => {
    expect(CHANGE_STATUS).toEqual({ BAD_ACTION: 400, BAD_RELEASE: 400, ALREADY_TRACKED: 409, NOT_TRACKED: 409 })
  })
})

describe('featureCheckRefusal', () => {
  it('a release with a feature passes; none, a bad config or a Jira failure is refused with its code', () => {
    expect(featureCheckRefusal({ ok: true, found: true }, '27.1')).toBeNull()
    expect(featureCheckRefusal({ ok: true, found: false }, '27.3')).toEqual({ error: 'NO_FEATURES', release: '27.3' })
    expect(featureCheckRefusal({ ok: false, code: 'CONFIG_INVALID' }, '27.1')).toEqual({ error: 'CONFIG_INVALID' })
    expect(featureCheckRefusal({ ok: false, code: 'AUTH' }, '27.1')).toEqual({ error: 'JIRA_UNREACHABLE', code: 'AUTH' })
  })
})

describe('releaseChangeLine', () => {
  it('is { at, action, release } only, and replays into the tracked list', () => {
    const add = releaseChangeLine({ action: 'add', release: '27.1', extra: 'x' }, '2026-11-24T01:00:00.000Z')
    const remove = releaseChangeLine({ action: 'remove', release: '26.12' }, '2026-11-24T02:00:00.000Z')
    expect(add).toEqual({ at: '2026-11-24T01:00:00.000Z', action: 'add', release: '27.1' })
    expect(trackedReleases(tracked, [add, remove])).toEqual(['27.1'])
  })
})
