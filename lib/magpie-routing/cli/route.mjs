#!/usr/bin/env node

import { resolveRoute } from '../route-policy.mjs'

const USAGE = 'Usage: route.mjs <skill> <explicit-stage>'

function main(args) {
  if (args.length !== 2) throw new Error(USAGE)
  return resolveRoute({ skill: args[0], stage: args[1] })
}

try {
  process.stdout.write(`${main(process.argv.slice(2))}\n`)
} catch (error) {
  process.stderr.write(`${error.message}\n`)
  process.exitCode = 2
}
