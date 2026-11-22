import { describe, expect, test } from 'vitest'
import { isSamePr, parsePrUrl, prLinkEvent, prLinkFileName, prSubject } from '../../lib/pr/prLinkEvent.mjs'

// T11b: the pr-link event record-pr writes for a direct fix, in the shape harness-scorecard's fixJobs reader reads.
const URL_25302 = 'https://github.com/mstr-kiai/web-dossier/pull/25302'
const block = { state: 'valid', job: 'Fixture_Job_WDIO', build: 409, tcsFixed: ['TC00001_01'],
  tcsNotFixed: [{ id: 'TC00002_02', reason: 'product defect' }] }

describe('parsePrUrl', () => {
  test('accepts a GitHub pull request URL, with or without a trailing slash', () => {
    const pr = { url: URL_25302, repository: 'mstr-kiai/web-dossier', number: 25302 }
    expect(parsePrUrl(URL_25302)).toEqual(pr)
    expect(parsePrUrl(`${URL_25302}/`)).toEqual(pr)
  })

  test.each([
    'http://github.com/mstr-kiai/web-dossier/pull/1', 'https://github.com/mstr-kiai/pull/1',
    'https://github.com/mstr-kiai/web-dossier/issues/1', 'https://github.com/mstr-kiai/web-dossier/pull/0',
    'https://github.com.evil.test/a/b/pull/1', 'https://github.com/a/b/pull/1/files', '', undefined,
    'https://github.com/./web-dossier/pull/1', 'https://github.com/../web-dossier/pull/1',
    'https://github.com/mstr-kiai/./pull/1', 'https://github.com/mstr-kiai/../pull/1',
  ])('refuses %s', url => expect(parsePrUrl(url)).toBeNull())
})

describe('prSubject', () => {
  test('takes the job and every TC the results block names', () => {
    expect(prSubject(block)).toEqual({ job: 'Fixture_Job_WDIO', build: 409, tcs: ['TC00001_01', 'TC00002_02'] })
  })

  test('is null without a valid block, a job or a TC', () => {
    expect(prSubject({ state: 'absent' })).toBeNull()
    expect(prSubject({ ...block, job: undefined })).toBeNull()
    expect(prSubject({ ...block, tcsFixed: [], tcsNotFixed: [] })).toBeNull()
  })
})

describe('prLinkEvent', () => {
  const pr = parsePrUrl(URL_25302)
  const subject = prSubject(block)

  test('names the task, the PR and the obligation the reader resolves TCs from', () => {
    expect(prLinkEvent({ pr, subject, now: '2026-11-22T03:04:05.000Z' })).toEqual({
      now: '2026-11-22T03:04:05.000Z', owner: 'qa-wdio-fix-jobs',
      taskKey: 'Fixture_Job_WDIO:TC00001_01:20261122', eventId: 'Fixture_Job_WDIO:TC00001_01:20261122:pr-25302',
      kind: 'pr-link', repository: 'mstr-kiai/web-dossier', number: 25302, relation: 'delivers', url: URL_25302,
      obligation: { kind: 'wdio-job-failure', job: 'Fixture_Job_WDIO', failedTcs: ['TC00001_01', 'TC00002_02'], build: '409' },
    })
  })

  test('leaves the inputs untouched', () => {
    const frozen = Object.freeze({ ...subject, tcs: Object.freeze([...subject.tcs]) })
    expect(() => prLinkEvent({ pr: Object.freeze({ ...pr }), subject: frozen, now: '2026-11-22T00:00:00Z' })).not.toThrow()
  })

  test('file name and identity', () => {
    expect(prLinkFileName(pr)).toBe('pr-link-web-dossier-25302.json')
    expect(prLinkFileName(pr)).toMatch(/pr-link/)
    expect(isSamePr({ kind: 'pr-link', repository: 'mstr-kiai/web-dossier', number: 25302 }, pr)).toBe(true)
    expect(isSamePr({ kind: 'pr-link', repository: 'mstr-kiai/web-dossier', number: '25302' }, pr)).toBe(true)
    expect(isSamePr({ kind: 'pr-link', repository: 'other/web-dossier', number: 25302 }, pr)).toBe(false)
    expect(isSamePr({ kind: 'task-start' }, pr)).toBe(false)
    expect(isSamePr(null, pr)).toBe(false)
  })
})
