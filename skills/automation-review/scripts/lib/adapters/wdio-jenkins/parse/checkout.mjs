// `Checking out Revision <sha> (refs/remotes/origin/<branch>)` → checkouts; test repo pick. Pure.
import { toLines, matchLines } from './lines.mjs'

const CHECKOUT = /^Checking out Revision ([0-9a-f]{7,40}) \((?:refs\/remotes\/)?(?:origin\/)?([^)\s]+)\)/

/** @returns {{ sha: string, branch: string, line: number }[]} */
export const parseCheckouts = (raw) =>
  matchLines(toLines(raw), CHECKOUT, (m, line) => ({ sha: m[1], branch: m[2], line }))

/** The test repo is the checkout whose branch equals the env line's `--branch`; last one wins. */
export const testRepoCommit = (checkouts, branch) =>
  (branch ? checkouts.findLast((c) => c.branch === branch) : undefined) ?? null
