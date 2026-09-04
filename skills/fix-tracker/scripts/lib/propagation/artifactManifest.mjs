import { mapConcurrent } from '../execution/concurrency.mjs'

async function mojoCommit(manifests, version, manifest, artifact) {
  if (manifest?.[artifact]?.commit_hash) return manifest[artifact].commit_hash
  return version ? manifests.mojoCommit(version, 'm2021', artifact) : null
}

function diagnostic(warVersion, reason, fields = {}) {
  return { kind: 'artifact-manifest-diagnostic', war_version: warVersion, reason, ...fields }
}

async function inspectWar({ warVersion, rootCommit, rootRepository, manifests, github }) {
  const artifacts = manifests.artifacts ?? {}
  const webDossierArtifact = artifacts.web_dossier_artifact ?? 'web-dossier'
  const biwebArtifact = artifacts.biweb_artifact ?? 'BIWeb'
  const mojoArtifact = artifacts.mojojs_artifact ?? 'MojoJS'
  const webDossier = await manifests.webDossier(warVersion, 'm2021', webDossierArtifact)
  if (!webDossier) return { diagnostic: diagnostic(warVersion, 'missing-web-dossier-manifest') }
  const biwebEntry = webDossier[biwebArtifact]
  const biwebVersion = biwebEntry?.version
  if (!biwebVersion) return { diagnostic: diagnostic(warVersion, 'missing-biweb-version') }
  const biweb = await manifests.biweb(biwebVersion, 'm2021', biwebArtifact)
  if (!biweb) return { diagnostic: diagnostic(warVersion, 'missing-biweb-manifest', { biweb_version: biwebVersion }) }
  const mojoEntry = biweb[mojoArtifact]
  if (!mojoEntry) return { diagnostic: diagnostic(warVersion, 'missing-mojojs-manifest', { biweb_version: biwebVersion }) }
  const mojoVersion = mojoEntry.version ?? null
  const commit = await mojoCommit(manifests, mojoVersion, { ...biweb, [mojoArtifact]: mojoEntry }, mojoArtifact)
  if (!commit && !mojoVersion) return { diagnostic: diagnostic(warVersion, 'missing-mojojs-version', { biweb_version: biwebVersion }) }
  if (!commit) return { diagnostic: diagnostic(warVersion, 'missing-mojojs-commit', { biweb_version: biwebVersion, mojojs_version: mojoVersion }) }
  const contains = Boolean(await github.commitContains(rootRepository, rootCommit, commit))
  if (!contains) return { diagnostic: diagnostic(warVersion, 'root-commit-not-contained', { biweb_version: biwebVersion, mojojs_version: mojoVersion, mojojs_commit: commit }) }
  return { evidence: {
    kind: 'artifact-manifest-chain', war_version: warVersion,
    web_dossier_commit: webDossier[webDossierArtifact]?.commit_hash ?? null,
    biweb_version: biwebVersion, biweb_commit: biwebEntry?.commit_hash ?? null,
    mojojs_version: mojoVersion, mojojs_commit: commit,
    ancestry: { repository: rootRepository, ancestor: rootCommit, descendant: commit, contains },
  } }
}

// The analysis form retains rejected candidates for future containment diagnostics.
// Legacy callers can keep using containingWarEvidence(), whose successful array is unchanged.
export async function containingWarAnalysis({ warVersions, rootCommit, rootRepository, manifests, github, concurrency = 4 }) {
  const results = await mapConcurrent(warVersions, concurrency, async (warVersion) => {
    return inspectWar({ warVersion, rootCommit, rootRepository, manifests, github })
  })
  return {
    evidence: results.flatMap((result) => result.evidence ? [result.evidence] : []),
    diagnostics: results.flatMap((result) => result.diagnostic ? [result.diagnostic] : []),
  }
}

export async function containingWarEvidence(args) {
  const analysis = await containingWarAnalysis(args)
  return analysis.evidence
}

export async function containingWarVersions(args) {
  const evidence = await containingWarEvidence(args)
  return evidence.map((item) => item.war_version)
}
