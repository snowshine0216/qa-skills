#!/usr/bin/env node
// Thin stdout of resolveMainRepoRoot. mainRoot.sh delegates here when the
// git-common-dir parent is a managed clone, so bash and node cannot disagree.
import { resolveMainRepoRoot } from '../paths.mjs'
import { isMainModule } from '../../isMainModule.mjs'

export function runResolveMainRootCli(argv = process.argv.slice(2), io = console) {
  const cwd = argv[0] || process.cwd()
  try {
    io.log(resolveMainRepoRoot({ cwd }))
    return 0
  } catch (error) {
    io.error(String(error.message || error))
    return 1
  }
}

if (isMainModule(import.meta.url)) {
  process.exit(runResolveMainRootCli())
}
