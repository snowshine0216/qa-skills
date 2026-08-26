import { cpSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { git } from './gitOrigin.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const SQL_VIEW = join(HERE, '../../analyze/fixtures/sql-view-checkout')

export function seedSqlView(originRoot) {
  cpSync(join(SQL_VIEW, 'tests'), join(originRoot, 'tests'), { recursive: true })
  git(originRoot, 'add', '-A')
  git(originRoot, 'commit', '-qm', 'sql-view stub')
  const head = git(originRoot, 'rev-parse', 'HEAD')
  git(originRoot, 'update-ref', 'refs/remotes/origin/m2021', head)
  return head
}
