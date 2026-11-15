// Risky-change scan over GitHub PR files. Pure. Reuses the qa-wdio-fix-jobs diff scanner (and its
// SAFETY_FLAGS) so fix-jobs and the scorecard agree. GitHub's `patch` field is the hunks only, so
// each file gets the git headers the scanner reads paths from. Only paths and flags leave here.
import { scanPatch } from '../../../../../qa-wdio-fix-jobs/scripts/lib/scan/diffScan.mjs'

const NO_FILE = '/dev/null'

const headerOf = ({ filename, status, previous_filename: previous }) => {
  const oldPath = previous ?? filename
  const lines = [`diff --git a/${oldPath} b/${filename}`]
  const renamed = previous && previous !== filename ? [`rename from ${previous}`, `rename to ${filename}`] : []
  const minus = status === 'added' ? NO_FILE : `a/${oldPath}`
  const plus = status === 'removed' ? NO_FILE : `b/${filename}`
  return [...lines, ...renamed, `--- ${minus}`, `+++ ${plus}`]
}

const diffOf = (file) => [...headerOf(file), ...(typeof file.patch === 'string' ? [file.patch] : [])].join('\n')

export const scanPrFiles = (files) => ({
  risky: scanPatch(files.map(diffOf).join('\n')).flags,
  files: files.map((file) => file.filename),
})
