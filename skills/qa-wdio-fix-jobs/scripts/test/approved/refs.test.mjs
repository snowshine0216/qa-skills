// ADR 0055: approved-draft pushes only areview/<profile>/<tc> of a github.com web-dossier origin.
import { describe, expect, it } from 'vitest'
import { fixBranchErrors, githubRepoOf, isPrOfRepo } from '../../lib/approved/refs.mjs'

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

// Checkpoint F L11: every regex metacharacter of the slug is escaped, not only the first '.'.
describe('isPrOfRepo', () => {
  it('accepts a pull request URL of exactly that repository', () => {
    expect(isPrOfRepo('https://github.com/mstr-kiai/web-dossier/pull/567', 'mstr-kiai/web-dossier')).toBe(true)
    expect(isPrOfRepo('https://github.com/my.org.x/web-dossier/pull/1', 'my.org.x/web-dossier')).toBe(true)
  })

  it('refuses another repository, even one a half-escaped slug would match', () => {
    expect(isPrOfRepo('https://github.com/my.orgZx/web-dossier/pull/1', 'my.org.x/web-dossier')).toBe(false)
    expect(isPrOfRepo('https://github.com/evil/web-dossier/pull/1', 'mstr-kiai/web-dossier')).toBe(false)
    expect(isPrOfRepo('https://github.com/mstr-kiai/web-dossier/pull/1/files', 'mstr-kiai/web-dossier')).toBe(false)
  })
})
