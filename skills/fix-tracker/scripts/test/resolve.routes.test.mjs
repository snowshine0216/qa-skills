import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { resolveFix } from '../lib/resolve.mjs'

const topology = JSON.parse(readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'config', 'topology.json'),
  'utf8',
))

describe('route-aware resolveFix', () => {
  it('rejects an invalid route catalog before it calls GitHub', async () => {
    const invalid = structuredClone(topology)
    invalid.routes['mstr-kiai/web-dossier'].m2021.terminal.targets[0].required = 'true'
    const deps = { github: { prView: () => { throw new Error('network must not run') } }, jenkins: {} }

    await expect(resolveFix({ rootPr: { owner: 'mstr-kiai', repo: 'web-dossier', number: 1 }, topology: invalid, deps }))
      .rejects.toThrow('Invalid route catalog')
  })

  it('resolves a direct web-dossier root into generic target records', async () => {
    const deps = {
      github: {
        prView: () => ({ merged: true, mergedAt: '2026-01-01T00:00:00Z', baseRefName: 'm2021', mergeCommit: 'fix' }),
        commitContains: (_repo, ancestor, descendant) => ancestor === 'fix' && descendant === 'fix',
        fileAtRef: () => JSON.stringify({ dependencies: { 'web-dossier': { commit_hash: 'fix', version: 'war-1' } } }),
      },
      jenkins: { listBuildRows: (job) => job.includes('web-dossier-.-m2021-.-stage-1-dev')
        ? [{ number: 1, result: 'SUCCESS', version: 'war-1', checkoutSha: 'fix' }]
        : [{ number: 2, result: 'SUCCESS', version: 'image-1', checkoutSha: 'container' }] },
    }
    const fix = await resolveFix({ rootPr: { owner: 'mstr-kiai', repo: 'web-dossier', number: 1 }, topology, deps })
    expect(fix.terminal.targets.map((target) => [target.id, target.matches.length])).toEqual([['web-dossier-war', 1], ['web-dossier-image', 1]])
    expect(fix.propagation.terminal_source).toMatchObject({ repository: 'mstr-kiai/web-dossier', commit: 'fix' })
    expect(fix.terminal.targets[0].matches[0].evidence).toMatchObject({ kind: 'source-ancestry', ancestor: 'fix', descendant: 'fix', contains: true })
  })

  it('tracks MojoJS through manifests into every containing WAR and embedded image', async () => {
    const deps = {
      github: {
        prView: () => ({ merged: true, mergedAt: '2026-01-01T00:00:00Z', baseRefName: 'm2021', mergeCommit: 'fix' }),
        commitContains: (_repo, ancestor, descendant) => ancestor === 'fix' && ['fix', 'mojo-descendant'].includes(descendant),
      },
      jenkins: { listBuildRows: (job) => {
        if (job.includes('mojojs')) return [{ number: 7, result: 'SUCCESS', version: 'mojo-1', checkoutSha: 'fix' }]
        if (job.includes('web-dossier-.-m2021-.-stage-1-dev')) return [{ number: 10, result: 'SUCCESS', version: 'war-a', checkoutSha: 'wd-a' }, { number: 11, result: 'RUNNING', version: 'war-b', checkoutSha: 'wd-b' }]
        return [{ number: 20, result: 'SUCCESS', version: 'image-does-not-equal-war', checkoutSha: 'container-a' }]
      } },
      manifests: {
        webDossier: (version) => ({ BIWeb: { version: `bi-${version}` } }),
        biweb: (version) => ({ MojoJS: { version: 'mojo-1', commit_hash: version === 'bi-war-a' ? 'mojo-descendant' : 'old' } }),
        mojoCommit: () => null,
      },
      artifacts: { embeddedArtifact: () => ({ version: 'war-a', commit_hash: 'wd-a' }) },
    }
    const fix = await resolveFix({ rootPr: { owner: 'mstr-kiai', repo: 'mojojs', number: 10126 }, topology, deps })
    expect(fix.terminal.targets.map((target) => [target.id, target.matches.map((match) => match.number)])).toEqual([['web-dossier-war', [10]], ['web-dossier-image', [20]]])
    expect(fix.terminal.targets[1].matches[0].version).toBe('image-does-not-equal-war')
    expect(fix.propagation.terminal_source.intermediate_builds).toEqual([{ number: 7, result: 'SUCCESS', version: 'mojo-1', checkoutSha: 'fix' }])
    expect(fix.propagation.terminal_source.since).toBe('2026-01-01T00:00:00Z')
    expect(fix.terminal.targets[0].matches[0].evidence).toMatchObject({ kind: 'artifact-manifest-chain', war_version: 'war-a', mojojs_commit: 'mojo-descendant' })
    expect(fix.terminal.targets[1].matches[0].evidence.verified_upstream_war).toMatchObject({ war_version: 'war-a' })
  })

  it('reads the report-editor source manifest and scans the distinct web-dossier consuming manifest', async () => {
    const calls = []
    const deps = {
      github: {
        prView: () => ({ merged: true, mergedAt: '2026-01-01T00:00:00Z', baseRefName: 'm2021', mergeCommit: 're-fix' }),
        fileAtRef: (_repo, path) => { calls.push(path); return JSON.stringify({ version: '1.2.3' }) },
        commitsForPath: (_repo, path) => { calls.push(path); return [{ sha: 'wd-fix', date: '2026-01-02T00:00:00Z', message: 'update react-report-editor version from 1.2.2 to 1.2.3' }] },
        commitContains: (_repo, ancestor, descendant) => ancestor === 'wd-fix' && descendant === 'wd-fix',
      },
      jenkins: { listBuildRows: (job) => job.includes('stage-1-dev') ? [{ number: 1, result: 'SUCCESS', version: 'war-1', checkoutSha: 'wd-fix' }] : [{ number: 2, result: 'SUCCESS', version: 'image-1', checkoutSha: 'container' }] },
      artifacts: { embeddedArtifact: () => ({ version: 'war-1', commit_hash: 'wd-fix' }) },
    }
    const fix = await resolveFix({ rootPr: { owner: 'mstr-modules', repo: 'react-report-editor', number: 1697 }, topology, deps })
    expect(calls).toEqual(['production/package.json', 'production/src/react/package.json'])
    expect(fix.terminal.targets[0].matches).toHaveLength(1)
  })

  it('uses route-declared CI, jobs, and manifest artifact names', async () => {
    const configured = structuredClone(topology)
    const route = configured.routes['mstr-kiai/mojojs'].m2021
    route.propagation.mojo_build.ci = 'mojo-ci'
    route.propagation.mojo_build.job = 'configured-mojo-job'
    route.propagation.manifests = {
      repository: 'configured-repository', web_dossier_artifact: 'custom-war', biweb_artifact: 'custom-biweb', mojojs_artifact: 'custom-mojo',
    }
    route.terminal.targets[0].ci = 'war-ci'
    route.terminal.targets[0].job = 'configured-war-job'
    route.terminal.targets[1].ci = 'image-ci'
    route.terminal.targets[1].job = 'configured-image-job'
    const calls = []
    const deps = {
      github: {
        prView: () => ({ merged: true, mergedAt: '2026-01-01T00:00:00Z', baseRefName: 'm2021', mergeCommit: 'fix' }),
        commitContains: (_repo, ancestor, descendant) => ancestor === 'fix' && ['fix', 'descendant'].includes(descendant),
      },
      jenkins: { listBuildRows: (job, _window, _run, _docker, ci) => {
        calls.push({ job, ci })
        if (job === 'configured-mojo-job') return [{ number: 1, version: 'mojo-1', checkoutSha: 'fix' }]
        if (job === 'configured-war-job') return [{ number: 2, version: 'war-1', checkoutSha: 'wd' }]
        return [{ number: 3, version: 'image-1', checkoutSha: 'image' }]
      } },
      manifests: {
        webDossier: (_version, _branch, artifact) => { calls.push({ artifact }); return { 'custom-biweb': { version: 'bi-1' } } },
        biweb: (_version, _branch, artifact) => { calls.push({ artifact }); return { 'custom-mojo': { version: 'mojo-1', commit_hash: 'descendant' } } },
        mojoCommit: (_version, _branch, artifact) => { calls.push({ artifact }); return null },
      },
      artifacts: { embeddedArtifact: () => ({ version: 'war-1', commit_hash: 'wd' }) },
    }
    await resolveFix({ rootPr: { owner: 'mstr-kiai', repo: 'mojojs', number: 1 }, topology: configured, deps })
    expect(calls).toEqual(expect.arrayContaining([
      { job: 'configured-mojo-job', ci: 'mojo-ci' }, { job: 'configured-war-job', ci: 'war-ci' }, { job: 'configured-image-job', ci: 'image-ci' },
      { artifact: 'custom-war' }, { artifact: 'custom-biweb' },
    ]))
  })
})
