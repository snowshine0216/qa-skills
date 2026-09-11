import { describe, expect, it } from 'vitest'
import { INTRODUCTION_SCHEMA_VERSION } from '../../lib/introduction/schema.mjs'
import { buildIntroductionDraftTask, stubIntroductionDraft } from '../../lib/introduction/spawnTask.mjs'

const item = {
  key: 'BCFR-T001',
  rcaClass: 'missed-test',
  rcaGist: 'Coverage missed the export filter.',
  reportBuild: 'MicroStrategy ONE December 2025',
}

const taskFor = (extras = {}) => buildIntroductionDraftTask({
  keys: [item],
  release: '25.12',
  features: [{ key: 'BCIN-157', summary: 'Export filter for Library-Report' }],
  ...extras,
})

describe('buildIntroductionDraftTask', () => {
  it('mentions not to call Jira, persist records, or overwrite rcaClass', () => {
    const task = taskFor()
    expect(task).toMatch(/never call Jira/i)
    expect(task).toMatch(/never persist/i)
    expect(task).toMatch(/never overwrite rcaClass/i)
    expect(task).toMatch(/never auto-accept/i)
    expect(task).toContain('## Keys')
    expect(task).toContain(JSON.stringify(['BCFR-T001']))
    expect(task).toContain('## Release')
    expect(task).toContain('25.12')
    expect(task).toContain('## Sanitized sources')
    expect(task).toContain('Coverage missed the export filter.')
    expect(task).toContain('## Features')
    expect(task).toContain('BCIN-157')
    expect(task).toContain(INTRODUCTION_SCHEMA_VERSION)
    expect(task).not.toMatch(/Acme Fixture Co|INC0099999|SN8888888/i)
  })

  it('includes pull requests when provided and omits them otherwise', () => {
    expect(taskFor()).not.toContain('## Pull requests')
    const withPrs = taskFor({
      prs: [{
        key: 'BCIN-157',
        prs: [{
          url: 'https://github.com/mstr-kiai/web-dossier/pull/42',
          owner: 'mstr-kiai',
          repo: 'web-dossier',
          number: 42,
        }],
      }],
    })
    expect(withPrs).toContain('## Pull requests')
    expect(withPrs).toContain('https://github.com/mstr-kiai/web-dossier/pull/42')
  })
})

describe('stubIntroductionDraft', () => {
  it('writes unresolved drafts without stamping a Feature', () => {
    const parsed = JSON.parse(stubIntroductionDraft('work/batch-001.json', taskFor()))
    expect(parsed).toEqual([{
      schemaVersion: INTRODUCTION_SCHEMA_VERSION,
      key: 'BCFR-T001',
      release: '25.12',
      introducedByFeature: null,
      decision: 'unresolved',
      gist: 'Need more evidence to match a Feature.',
    }])
  })
})
