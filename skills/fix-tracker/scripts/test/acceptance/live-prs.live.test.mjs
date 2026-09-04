import { describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { resolveFix } from '../../lib/resolve.mjs'
import { addEntry } from '../../lib/registry.mjs'
import { runSweep } from '../../lib/sweep.mjs'
import { createJfrogManifests } from '../../lib/artifacts/jfrogManifests.mjs'
import { embeddedArtifact } from '../../lib/containment/embeddedArtifact.mjs'
import { assertEvidence } from './liveEvidence.mjs'
import { requestedCases } from './requestedCases.mjs'
import { createFrozenJenkins } from './frozenJenkins.mjs'
import * as github from '../../lib/github.mjs'
import * as jenkins from '../../lib/jenkins.mjs'

const enabled = process.env.FIX_TRACKER_LIVE === '1'
const topology = JSON.parse(readFileSync(join(process.cwd(), 'skills/fix-tracker/config/topology.json'), 'utf8'))
const numbers = (rows) => rows.map((row) => row.number).sort((a, b) => a - b)
const contains = (repo, ancestor, descendant) => github.commitContains(repo, ancestor, descendant)

const artifactKeys = (artifacts) => ({
  webDossier: artifacts.web_dossier_artifact ?? 'web-dossier',
  biweb: artifacts.biweb_artifact ?? 'BIWeb',
  mojo: artifacts.mojojs_artifact ?? 'MojoJS',
})

async function mojoWarEvidence(version, rootCommit, manifests, artifacts, cache) {
  const read = (key, load) => cache.has(key) ? cache.get(key) : cache.set(key, load()).get(key)
  const names = artifactKeys(artifacts)
  const wd = await read(`wd:${version}`, () => manifests.webDossier(version, 'm2021', names.webDossier))
  const biwebEntry = wd?.[names.biweb]
  const biwebVersion = biwebEntry?.version
  const biweb = biwebVersion ? await read(`biweb:${biwebVersion}`, () => manifests.biweb(biwebVersion, 'm2021', names.biweb)) : null
  const mojoEntry = biweb?.[names.mojo]
  const mojoVersion = mojoEntry?.version
  const mojoCommit = mojoEntry?.commit_hash ?? (mojoVersion ? await read(`mojo:${mojoVersion}`, () => manifests.mojoCommit(mojoVersion, 'm2021', names.mojo)) : null)
  const included = mojoCommit ? await read(`compare:${rootCommit}:${mojoCommit}`, () => contains('mstr-kiai/mojojs', rootCommit, mojoCommit)) : false
  if (!mojoCommit || !included) return null
  return { war_version: version, web_dossier_commit: wd?.[names.webDossier]?.commit_hash ?? null, biweb_version: biwebVersion, biweb_commit: biwebEntry?.commit_hash ?? null, mojojs_version: mojoVersion, mojojs_commit: mojoCommit }
}

async function expectedTargets(fix, root, frozenJenkins) {
  const manifests = fix.route.propagation.kind === 'artifact-manifest-chain'
    ? createJfrogManifests({ repository: fix.route.propagation.manifests.repository, artifacts: fix.route.propagation.manifests }) : null
  const expected = new Map()
  const cache = new Map()
  let containingWars = new Map()
  for (const target of fix.route.terminal.targets) {
    const rows = await frozenJenkins.listBuildRows(target.job, undefined, undefined, target.docker_repository, target.ci)
    if (target.containment.kind === 'source-ancestry') {
      const hits = []
      for (const row of rows) if (await contains(fix.propagation.terminal_source.repository, fix.propagation.terminal_source.commit, row.checkoutSha)) hits.push(row)
      expected.set(target.id, hits)
      continue
    }
    if (target.containment.kind === 'artifact-manifest-chain') {
      const evidence = await Promise.all(rows.map((row) => mojoWarEvidence(row.version, root.mergeCommit, manifests, fix.route.propagation.manifests, cache)))
      const pairs = rows.map((row, index) => [row, evidence[index]]).filter(([, item]) => item)
      const hits = pairs.map(([row]) => row)
      containingWars = new Map(pairs.map(([row, item]) => [row.version, item]))
      expected.set(target.id, hits)
      continue
    }
    const hits = []
    for (const row of rows) {
      const artifact = await embeddedArtifact({ row, target, github })
      const direct = target.containment.kind === 'embedded-artifact-ancestry'
        && await contains(fix.propagation.terminal_source.repository, fix.propagation.terminal_source.commit, artifact?.commit_hash)
      const propagated = target.containment.kind === 'embedded-artifact-reference' && containingWars.has(artifact?.version)
      if (direct || propagated) hits.push(row)
    }
    expected.set(target.id, hits)
  }
  return expected
}

async function assertTemporarySweep({ owner, repo, number, releaseLine, frozenJenkins }) {
  const repoRoot = mkdtempSync(join(tmpdir(), 'fix-tracker-live-'))
  const rootPr = { owner, repo, number }
  try {
    addEntry(repoRoot, { key: `${owner}/${repo}#${number}`, root_pr: rootPr, release_line: releaseLine, source: 'acceptance' })
    const snapshot = await runSweep({
      repoRoot, topology, now: new Date().toISOString(),
      config: { jql: '', thresholds: { stallHours: 24, autoStallHours: 6 }, archiveDays: 30 },
      deps: { github, jenkins: frozenJenkins },
    })
    const card = [...snapshot.fixes, ...snapshot.archived].find((item) => item.key === `${owner}/${repo}#${number}`)
    expect(card).toMatchObject({ rootPr, release_line: releaseLine })
  } finally {
    rmSync(repoRoot, { recursive: true, force: true })
  }
}

describe.skipIf(!enabled)('live requested PR containment', () => {
  it.each(requestedCases)('%s/%s#%i equals independently derived retained target matches', async (owner, repo, number, releaseLine, targetIds) => {
    const root = await github.prView(`${owner}/${repo}`, number)
    const frozenJenkins = createFrozenJenkins(jenkins)
    const fix = await resolveFix({ rootPr: { owner, repo, number }, topology, deps: { github, jenkins: frozenJenkins } })
    expect(fix.unsupported_route).toBeUndefined()
    expect(root.merged).toBe(true)
    expect(fix.release_line).toBe(releaseLine)
    expect(fix.hops[0].downstream_change).toMatchObject({ ref: number, merged: true })
    expect(fix.terminal.targets.map((target) => target.id)).toEqual(targetIds)
    expect(root.mergeCommit).toEqual(expect.any(String))
    if (fix.route.propagation.kind === 'package-manifest') {
      expect(fix.propagation.terminal_source).toMatchObject({ repository: fix.route.propagation.downstream_repository, commit: expect.any(String) })
      expect(fix.hops[1].downstream_change).toMatchObject({ type: 'commit', ref: fix.propagation.terminal_source.commit, merged: true })
    } else {
      expect(fix.propagation.terminal_source).toMatchObject({ repository: `${owner}/${repo}`, commit: root.mergeCommit })
    }
    const expected = await expectedTargets(fix, root, frozenJenkins)
    const required = fix.terminal.targets.filter((target) => target.required)
    expect(required.length).toBeGreaterThan(0)
    for (const target of fix.terminal.targets) {
      expect(numbers(target.matches)).toEqual(numbers(expected.get(target.id) ?? []))
      target.matches.forEach((match) => assertEvidence(target, match))
    }
    expect(required.every((target) => target.matches.some((match) => match.result === 'SUCCESS'))).toBe(true)
    if (repo === 'mojojs') {
      expect(fix.propagation.terminal_source.intermediate_builds.length).toBeGreaterThan(0)
      expect(required.map((target) => target.id)).toEqual(expect.arrayContaining(['web-dossier-war', 'web-dossier-image']))
      expect(required[0].matches.some((match) => match.evidence?.kind === 'artifact-manifest-chain')).toBe(true)
      expect(required[1].matches.some((match) => match.embedded_artifact?.version)).toBe(true)
    }
    await assertTemporarySweep({ owner, repo, number, releaseLine, frozenJenkins })
  // m2021 retained scans run both the resolver and an independent raw-evidence oracle;
  // production's full retained history can exceed five minutes without being incorrect.
  }, 600_000)
})
