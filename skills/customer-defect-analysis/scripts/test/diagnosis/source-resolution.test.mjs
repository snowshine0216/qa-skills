import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { resolveSourceRepository } from '../../lib/diagnosis/source-resolution.mjs'

describe('source repository resolution', () => {
  it('uses the portable diagnosing-bugs catalog name', () => {
    const path = fileURLToPath(new URL('../../../references/source-resolution.md', import.meta.url))
    expect(readFileSync(path, 'utf8')).toContain('diagnosing-bugs')
    expect(readFileSync(path, 'utf8')).not.toContain('.agents/skills')
  })

  it('prefers an evidence-backed local clone', () => {
    expect(resolveSourceRepository({
      repositoryRoot: '/repos',
      localDirectories: ['web-dossier'],
      approvedHosts: ['github.example'],
      evidence: [{ repository: 'web-dossier', url: 'https://github.example/org/web-dossier.git', evidence: ['ticket.json'] }],
    })).toEqual({
      status: 'local',
      repository: 'web-dossier',
      path: '/repos/web-dossier',
      url: 'https://github.example/org/web-dossier.git',
    })
  })

  it('permits cloning only from one unambiguous evidence-backed URL', () => {
    expect(resolveSourceRepository({
      repositoryRoot: '/repos',
      localDirectories: [],
      approvedHosts: ['github.example'],
      evidence: [{ repository: 'web-dossier', url: 'https://github.example/org/web-dossier.git', evidence: ['ticket.json'] }],
    })).toEqual(expect.objectContaining({ status: 'clone-required', path: '/repos/web-dossier' }))
  })

  it('does not guess when repository evidence is ambiguous or missing', () => {
    expect(resolveSourceRepository({
      repositoryRoot: '/repos',
      localDirectories: [],
      approvedHosts: ['github.example'],
      evidence: [
        { repository: 'web', url: 'https://github.example/org/web.git', evidence: ['ticket.json'] },
        { repository: 'web-dossier', url: 'https://github.example/org/web-dossier.git', evidence: ['ticket.json'] },
      ],
    })).toEqual(expect.objectContaining({ status: 'unresolved', nextStep: expect.stringMatching(/clarify/i) }))
  })

  it.each([
    { repository: '../escape', url: 'https://github.example/org/web.git' },
    { repository: 'web', url: 'https://foreign.example/org/web.git' },
    { repository: 'web', url: 'https://github.example/org/web.git', evidence: [] },
  ])('rejects unsafe repository identity, host, or missing provenance', (candidate) => {
    expect(resolveSourceRepository({
      repositoryRoot: '/repos', localDirectories: [], approvedHosts: ['github.example'], evidence: [candidate],
    })).toEqual(expect.objectContaining({ status: 'unresolved' }))
  })
  it.each([
    'https://user:pass@github.example/org/web.git',
    'https://github.example/org/web.git?token=live',
    'https://github.example/org/web.git#secret',
    'https://github.example/login',
    'https://github.example/org',
  ])('rejects credential-bearing or non-repository URL %s', (url) => {
    expect(resolveSourceRepository({
      repositoryRoot: '/repos', localDirectories: [], approvedHosts: ['github.example'],
      evidence: [{ repository: 'web', url, evidence: ['ticket.json'] }],
    }).status).toBe('unresolved')
  })
  it('rejects a repository name that does not match the URL slug and prose provenance', () => {
    expect(resolveSourceRepository({
      repositoryRoot: '/repos', localDirectories: [], approvedHosts: ['github.example'],
      evidence: [{ repository: 'wrong-name', url: 'https://github.example/org/web.git', evidence: ['just a comment'] }],
    }).status).toBe('unresolved')
  })
  it.each(['ticket/../../outside', '/ticket/issue.json', 'ticket//issue.json', 'ticket/./issue.json'])('rejects non-contained provenance locator %s', (locator) => {
    expect(resolveSourceRepository({
      repositoryRoot: '/repos', localDirectories: [], approvedHosts: ['github.example'],
      evidence: [{ repository: 'web', url: 'https://github.example/org/web.git', evidence: [locator] }],
    }).status).toBe('unresolved')
  })
})
