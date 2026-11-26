// gh arguments of the blame read (SPEC-feature-delivery § 15.4). Pure. Read-only: REST GETs (with a jq
// projection) and GraphQL queries; every value is a raw -f variable, never part of the query text.
export const COMMITS_PER_QUERY = 50
const OID_RE = /^[0-9a-f]{40}$/

const BLAME_QUERY = 'query($owner: String!, $name: String!, $expr: String!, $path: String!) { repository(owner: $owner, name: $name) '
  + '{ object(expression: $expr) { ... on Commit { blame(path: $path) { ranges { startingLine endingLine commit { oid } } } } } } }'

const COMMIT_FIELDS = '... on Commit { oid committedDate messageHeadline associatedPullRequests(first: 5) { nodes { number title state baseRefName } } }'

const split = (repo) => repo.split('/')
const field = (name, value) => ['-f', `${name}=${value}`]

export const fixPrArgs = ({ repo, number }) =>
  ['api', `repos/${repo}/pulls/${number}`, '--method', 'GET', '--jq', '{base: .base.sha, head: .head.sha, ref: .base.ref, mergedAt: .merged_at}']

export const compareArgs = ({ repo, base, head }) =>
  ['api', `repos/${repo}/compare/${base}...${head}`, '--method', 'GET', '--jq', '{mergeBase: .merge_base_commit.sha}']

export const blameArgs = ({ repo, sha, path }) => {
  const [owner, name] = split(repo)
  return ['api', 'graphql', ...field('query', BLAME_QUERY), ...field('owner', owner), ...field('name', name), ...field('expr', sha), ...field('path', path)]
}

const commitsQuery = (count) => {
  const vars = Array.from({ length: count }, (_, i) => `, $o${i}: GitObjectID!`).join('')
  const aliases = Array.from({ length: count }, (_, i) => `c${i}: object(oid: $o${i}) { ${COMMIT_FIELDS} }`).join(' ')
  return `query($owner: String!, $name: String!${vars}) { repository(owner: $owner, name: $name) { ${aliases} } }`
}

// oids: at most COMMITS_PER_QUERY commit ids (40 hex characters each).
export const commitsArgs = ({ repo, oids }) => {
  if (!oids.every((oid) => OID_RE.test(oid))) throw new Error('BAD_OID')
  const [owner, name] = split(repo)
  return ['api', 'graphql', ...field('query', commitsQuery(oids.length)), ...field('owner', owner), ...field('name', name), ...oids.flatMap((oid, i) => field(`o${i}`, oid))]
}

// A rate limit (primary or secondary): the blame read stops; the rest waits for the next collect.
// A plain 403 (no access to one repo) is not one: it costs only that PR (review, 2026-11-26).
export const isRateLimit = (detail) => /rate limit|secondary|abuse|HTTP 429/i.test(String(detail ?? ''))

// A blame that ran out of time on GitHub's side (502 / 504, or GraphQL's in-band "Something went wrong … timeout")
// or ours: a file too big to blame in time.
export const isTimeout = (detail) => /HTTP 50[24]|timed out|timeout|ETIMEDOUT|Something went wrong/i.test(String(detail ?? ''))

// A failure worth retrying next collect (the PR is not cached), as opposed to a file GitHub cannot blame.
export const isTransient = (detail) => /HTTP 5\d\d|timed out|rate limit|HTTP 403|HTTP 429|ECONN|ETIMEDOUT|network/i.test(String(detail ?? ''))
