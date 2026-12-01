// Pure: the human-readable `check` report.

const short = (sha) => String(sha ?? '').slice(0, 8)

function evidenceText(e) {
  if (e.files) return e.files.map((f) => `${f.path} ${f.verdict}`).join(', ')
  if (e.pinnedVersion) {
    const by = e.pinnedBy ? e.pinnedBy.split('/').pop() : 'web-dossier'
    return `${e.pinnedArtifact} ${e.pinnedVersion} pinned by ${by} ${short(e.pinnedByCommit ?? e.webDossierCommit)} since ${e.pinBumpAt}; PR merged ${e.mergedAt}`
  }
  const compare = `(compare ${e.compareStatus})`
  if (e.snapshot) return `${e.image} ${e.tag} (first in container ${e.imageBuiltAt}) snapshot ${e.snapshot} ${compare}`
  if (e.app) return `app ${e.appVersion} commit ${short(e.deployed)} ${compare}`
  if (e.packageVersion) return `${e.package} ${e.packageVersion} via RRE ${e.rreVersion} via web-dossier ${short(e.webDossierCommit)} ${compare}`
  if (e.rreVersion) return `RRE ${e.rreVersion} via web-dossier ${short(e.webDossierCommit)} ${compare}`
  if (e.image) return `${e.image} ${e.tag} commit ${short(e.deployed)} ${compare}`
  return ''
}

function detail(record) {
  if (record.error) return `error: ${record.error}`
  if (record.reason) return record.reason
  return evidenceText(record.evidence ?? {})
}

function latestDetail(latest) {
  const e = latest.evidence ?? {}
  if (latest.error || latest.reason || e.deployed || e.files || e.pinnedVersion) return detail(latest)
  return `${e.tag ?? e.app ?? ''}${latest.sameBuild ? ' (same build as the target)' : ''}`
}

function prLines(pr) {
  const head = `  ${pr.repo}#${pr.number}  ${pr.method}  ${pr.verdict}  ${detail(pr)}`
  return [
    head,
    ...(pr.latest ? [`    latest: ${pr.latest.verdict}  ${latestDetail(pr.latest)}`] : []),
    ...(pr.requires?.metadataUpdate ? [`    requires: metadata update to ${pr.requires.metadataUpdate} (${pr.requires.files.join(', ')})`] : []),
    ...(pr.requires?.unknown ? [`    requires: metadata update unknown: ${pr.requires.unknown}`] : []),
    ...(pr.requires?.error ? [`    requires: unknown (error: ${pr.requires.error})`] : []),
    ...(pr.evidence?.changedFiles?.length ? [`    confirm in UI: ${pr.evidence.changedFiles.join(', ')}`] : []),
    ...(pr.warning ? [`    warning: ${pr.warning}`] : []),
  ]
}

export function renderCheckText(result) {
  const branch = result.branch ? `(branch ${result.branch})` : null
  const title = ['build-inclusion', result.key, 'on', result.target.label, branch].filter(Boolean).join(' ')
  return [
    title,
    ...result.prs.flatMap(prLines),
    '',
    `verdict: ${result.verdict}   nextAction: ${result.nextAction}`,
    `hint: ${result.hint}`,
  ].join('\n')
}
