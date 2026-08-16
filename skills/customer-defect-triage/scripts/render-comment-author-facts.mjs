#!/usr/bin/env node
import { parseRealCommand } from './lib/realEvidence/options.mjs'
import { renderCommentAuthorFacts } from './lib/realEvidence/renderer.mjs'

const parse = (args) => parseRealCommand('render', args)

export const runRenderer = async (args, overrides = {}) => {
  const input = parse(args);
  return renderCommentAuthorFacts(input, { ...overrides, attemptVersion: input.attemptVersion });
}

if (process.argv[1] === new URL(import.meta.url).pathname) {
  runRenderer(process.argv.slice(2)).catch((error) => {
    process.stderr.write(`${error.message}\n`)
    process.exitCode = error.message === 'REAL_E2_USAGE' ? 1 : 3
  })
}
