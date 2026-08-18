import { describe, expect, it } from 'vitest'
import { requestedSnapshotFamilies } from '../../lib/generator/requestedSnapshotFamilies.mjs'

describe('requestedSnapshotFamilies', () => {
  it('always requires jira and github on a jira+github production task', () => {
    expect(requestedSnapshotFamilies({
      requested_source_families: ['jira', 'github'],
    })).toEqual(['jira', 'github'])
  })

  it('requires jira and github even when the task list omitted github', () => {
    expect(requestedSnapshotFamilies({
      requested_source_families: ['jira'],
    })).toEqual(['jira', 'github'])
  })

  it('requires confluence when design was ingested via requested_source_families', () => {
    expect(requestedSnapshotFamilies({
      requested_source_families: ['jira', 'github', 'confluence'],
    })).toEqual(['jira', 'confluence', 'github'])
  })

  it('requires confluence when seed_confluence_url is set', () => {
    expect(requestedSnapshotFamilies({
      requested_source_families: ['jira', 'github'],
      seed_confluence_url: 'https://example.invalid/wiki/pages/1',
    })).toEqual(['jira', 'confluence', 'github'])
  })

  it('does not require confluence when design was not ingested', () => {
    expect(requestedSnapshotFamilies({
      requested_source_families: ['jira', 'github'],
      seed_confluence_url: null,
    })).toEqual(['jira', 'github'])
  })

  it('requires figma when seed_figma_url is set', () => {
    expect(requestedSnapshotFamilies({
      requested_source_families: ['jira', 'github'],
      seed_figma_url: 'https://www.figma.com/design/abc/Spec',
    })).toEqual(['jira', 'github', 'figma'])
  })

  it('requires figma when provided_figma_frames_manifest is set', () => {
    expect(requestedSnapshotFamilies({
      requested_source_families: ['jira', 'github'],
      provided_figma_frames_manifest: 'context/figma_frames_manifest_KEY.json',
    })).toEqual(['jira', 'github', 'figma'])
  })

  it('does not require figma from requested_source_families alone', () => {
    expect(requestedSnapshotFamilies({
      requested_source_families: ['jira', 'github', 'figma'],
    })).toEqual(['jira', 'github'])
  })

  it('never requires wiki or xf, even when those families were requested', () => {
    expect(requestedSnapshotFamilies({
      requested_source_families: ['jira', 'github', 'wiki', 'xf'],
    })).toEqual(['jira', 'github'])
  })
})
