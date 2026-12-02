const problem = (stage) => stage.error ? `error: ${stage.error}` : stage.reason ?? 'evidence unavailable'

function serverBuild(stage) {
  if (stage.verdict === 'unknown') return `server build: unknown  ${problem(stage)}`
  const e = stage.evidence
  return `server build: ${stage.verdict}  ${e.buildVersion} (Jenkins #${e.buildNumber})  ${e.url ?? e.job}`
}

function iserverImage(stage) {
  if (stage.verdict === 'unknown') return `iserver image: unknown  ${problem(stage)}`
  const e = stage.evidence
  return `iserver image: ${stage.verdict}  ${e.imageTag} (Jenkins #${e.buildNumber}, embeds server ${e.embeddedServerVersion})  ${e.url ?? e.job}`
}

function published(stage) {
  if (stage.verdict === 'unknown') return `published container: unknown  ${problem(stage)}`
  const e = stage.evidence
  const parts = e.rreVersion
    ? [`RRE ${e.rreVersion}`, `web-dossier ${e.tag}`, `container ${e.containerVersion}`]
    : [e.componentVersion ? `server ${e.componentVersion}` : null, `iserver ${e.tag}`, `container ${e.containerVersion}`]
  return `published container: ${stage.verdict}  ${parts.filter(Boolean).join('; ')}  ${e.source}`
}

function prLines(pr) {
  const head = `${pr.repo}#${pr.number} (branch ${pr.branch})`
  if (!pr.publishedContainer) return [head, `  ${pr.error ? `error: ${pr.error}` : pr.reason}`]
  return [
    head,
    ...(pr.serverBuild ? [`  ${serverBuild(pr.serverBuild)}`] : []),
    ...(pr.iserverImage ? [`  ${iserverImage(pr.iserverImage)}`] : []),
    `  ${published(pr.publishedContainer)}`,
  ]
}

export function renderFindText(result) {
  return ['build-inclusion find (latest successful builds and latest published container)',
    ...result.prs.flatMap((pr) => ['', ...prLines(pr)])].join('\n')
}
