// gh arguments of the blame read (SPEC-feature-delivery § 15.4). Pure. Read-only: REST GETs and GraphQL queries.
import { describe, expect, it } from 'vitest'
import { blameArgs, commitsArgs, compareArgs, fixPrArgs, isRateLimit, isTimeout, isTransient, COMMITS_PER_QUERY } from '../../../lib/readers/delivery/blameQueries.mjs'

const SHA = 'c7af3098a2596065f3ed8d86511b9e1c40770c04'
const OID = 'b73c487e0593e8a6f282422fba91b2862f7c8ff0'
const fieldOf = (args, name) => args[args.indexOf(args.find((a) => a.startsWith(`${name}=`)))].slice(name.length + 1)

describe('blame queries', () => {
  it('the fix PR and its merge base are REST GETs with a jq projection', () => {
    expect(fixPrArgs({ repo: 'mstr-kiai/mojojs', number: 10477 })).toEqual(['api', 'repos/mstr-kiai/mojojs/pulls/10477', '--method', 'GET', '--jq', '{base: .base.sha, head: .head.sha, ref: .base.ref, mergedAt: .merged_at}'])
    expect(compareArgs({ repo: 'mstr-kiai/mojojs', base: SHA, head: OID })).toEqual(['api', `repos/mstr-kiai/mojojs/compare/${SHA}...${OID}`, '--method', 'GET', '--jq', '{mergeBase: .merge_base_commit.sha}'])
  })

  it('blame passes owner, name, commit and path as raw -f variables (never inside the query text)', () => {
    const args = blameArgs({ repo: 'mstr-kiai/mojojs', sha: SHA, path: 'a b/@x".js' })
    expect(args.slice(0, 2)).toEqual(['api', 'graphql'])
    expect(args.filter((a) => a === '-F')).toEqual([])
    expect(fieldOf(args, 'query')).toMatch(/blame\(path: \$path\)/)
    expect(fieldOf(args, 'query')).not.toContain('a b')
    expect([fieldOf(args, 'owner'), fieldOf(args, 'name'), fieldOf(args, 'expr'), fieldOf(args, 'path')]).toEqual(['mstr-kiai', 'mojojs', SHA, 'a b/@x".js'])
  })

  it('commits are looked up by GitObjectID variables, one alias each', () => {
    const args = commitsArgs({ repo: 'mstr-kiai/server', oids: [OID, SHA] })
    const query = fieldOf(args, 'query')
    expect(query).toContain('$o0: GitObjectID!')
    expect(query).toContain('c1: object(oid: $o1)')
    expect(query).toContain('associatedPullRequests(first: 5)')
    expect(query).not.toContain(OID)
    expect([fieldOf(args, 'o0'), fieldOf(args, 'o1')]).toEqual([OID, SHA])
    expect(COMMITS_PER_QUERY).toBe(50)
  })

  it('commitsArgs refuses an id that is not 40 hex characters', () => {
    expect(() => commitsArgs({ repo: 'mstr-kiai/server', oids: ['not-a-sha'] })).toThrow('BAD_OID')
  })

  it('transient failures (5xx, timeouts, rate limits) are told apart from a file GitHub cannot blame', () => {
    expect(isTransient('HTTP 502: Bad Gateway')).toBe(true)
    expect(isTransient('gh timed out')).toBe(true)
    expect(isTransient('HTTP 403: API rate limit exceeded')).toBe(true)
    expect(isTransient('HTTP 429: Too Many Requests')).toBe(true)
    expect(isTransient("GraphQL: Could not resolve file for path 'x' (repository.object.blame)")).toBe(false)
  })

  it('a rate limit stops the read; a 502 / 504 or a gh timeout on a blame is a timeout', () => {
    expect(isRateLimit('HTTP 403: You have exceeded a secondary rate limit.')).toBe(true)
    expect(isRateLimit('HTTP 429: Too Many Requests')).toBe(true)
    expect(isRateLimit('HTTP 502: Bad Gateway')).toBe(false)
    expect(isTimeout('gh: HTTP 504')).toBe(true)
    expect(isTimeout('HTTP 502: Bad Gateway')).toBe(true)
    expect(isTimeout('gh timed out')).toBe(true)
    expect(isTimeout('HTTP 500: Internal Server Error')).toBe(false)
  })
})
