// The events/pr-link record `run.sh record-pr` writes for a direct fix's PR, in the shape harness-scorecard's
// fixJobs reader takes facts.pr from (kind 'pr-link', repository, number, now, and an obligation naming the
// job and TCs). Pure: no I/O, inputs are never mutated.
const PR_URL = /^https:\/\/github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)\/pull\/([1-9]\d*)\/?$/
// '.' and '..' match the name pattern but are path steps, never an owner or a repository.
const isPathStep = segment => segment === '.' || segment === '..'

/** A GitHub pull request URL → { url, repository, number }, or null. */
export function parsePrUrl(url) {
  const match = typeof url === 'string' ? PR_URL.exec(url) : null
  if (!match || isPathStep(match[1]) || isPathStep(match[2])) return null
  const [, owner, repo, number] = match
  return { url: `https://github.com/${owner}/${repo}/pull/${number}`, repository: `${owner}/${repo}`, number: Number(number) }
}

/** The parsed ai-qa results block of work/PR.md → { job, build, tcs } (fixed then not fixed), or null. */
export function prSubject(block) {
  if (block?.state !== 'valid' || typeof block.job !== 'string' || !block.job) return null
  const tcs = [...new Set([...(block.tcsFixed ?? []), ...(block.tcsNotFixed ?? []).map(entry => entry.id)])]
  return tcs.length ? { job: block.job, build: block.build, tcs } : null
}

const dayKey = now => now.slice(0, 10).replaceAll('-', '')

export function prLinkEvent({ pr, subject, now }) {
  const taskKey = `${subject.job}:${subject.tcs[0]}:${dayKey(now)}`
  return {
    now, owner: 'qa-wdio-fix-jobs', taskKey, eventId: `${taskKey}:pr-${pr.number}`, kind: 'pr-link',
    repository: pr.repository, number: pr.number, relation: 'delivers', url: pr.url,
    obligation: { kind: 'wdio-job-failure', job: subject.job, failedTcs: [...subject.tcs],
      ...(subject.build === undefined ? {} : { build: String(subject.build) }) },
  }
}

export const prLinkFileName = pr => `pr-link-${pr.repository.split('/')[1]}-${pr.number}.json`

/** True when an event already links this PR (written by record-pr or by hand). */
export const isSamePr = (event, pr) => event?.kind === 'pr-link' && event.repository === pr.repository &&
  Number(event.number) === pr.number
