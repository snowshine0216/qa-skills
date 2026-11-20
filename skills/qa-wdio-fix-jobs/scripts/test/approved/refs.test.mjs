// ADR 0055: approved-draft pushes only areview/<profile>/<tc> of a github.com web-dossier origin.
import { describe, expect, it } from 'vitest'
import { fixBranchErrors, githubRepoOf } from '../../lib/approved/refs.mjs'

describe('fixBranchErrors', () => {
  it('accepts areview/<profile>/<tc>', () => {
    expect(fixBranchErrors('areview/afternoon/TC85654')).toEqual([])
    expect(fixBranchErrors('areview/reporteditor/TC90192_04')).toEqual([])
  })

  it('refuses any other ref', () => {
    for (const branch of ['main', 'm2021', 'areview/afternoon', 'areview/Afternoon/TC1', 'areview/afternoon/TC1/x', 'refs/heads/areview/a/TC1', 'areview/a/../m2021', 'areview/a/TC1.lock', '']) {
      expect(fixBranchErrors(branch), branch).not.toEqual([])
    }
  })
})

describe('githubRepoOf', () => {
  it('reads owner and repo of a github.com remote (ssh or https)', () => {
    expect(githubRepoOf('git@github.com:mstr-kiai/web-dossier.git')).toEqual({ owner: 'mstr-kiai', repo: 'web-dossier', slug: 'mstr-kiai/web-dossier' })
    expect(githubRepoOf('https://github.com/mstr-kiai/web-dossier')).toEqual({ owner: 'mstr-kiai', repo: 'web-dossier', slug: 'mstr-kiai/web-dossier' })
  })

  it('is null for another host or a local path', () => {
    expect(githubRepoOf('git@gitlab.com:a/web-dossier.git')).toBeNull()
    expect(githubRepoOf('/tmp/origin.git')).toBeNull()
  })
})
