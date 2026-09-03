import { copyFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { writeDraft } from '../analyze/writeDraft.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))

export const SQL_VIEW_CHECKOUT = join(HERE, '..', 'analyze', 'fixtures', 'sql-view-checkout')
export const QA_PLAN_WITHOUT_26 = join(
  HERE, '..', 'inputs', 'fixtures', 'qa_plan_without_scenario-26.md',
)
export const QA_PLAN_FOLDER_FILTER = join(
  HERE, '..', 'inputs', 'fixtures', 'qa_plan_folder_filter.md',
)
export const DECLARED_BIND_MAP = join(HERE, '..', 'bind', 'fixtures', 'declared-bind-map.json')

const PQ2SM_URL = 'https://mci-pq2sm-dev.hypernow.microstrategy.com/MicroStrategyLibrary/'

export function copyQaPlan(dir, source = QA_PLAN_WITHOUT_26) {
  const dest = join(dir, 'qa_plan_final.md')
  copyFileSync(source, dest)
  return dest
}

export function writeRequestFile(dir, text) {
  const dest = join(dir, 'request.txt')
  writeFileSync(dest, `${text}\n`, 'utf8')
  return dest
}

export function sqlViewArgv(mainRoot, extras = []) {
  return [
    'BCIN-9122',
    '--env', 'pq2sm',
    '--automation-user', 'tqmsuser',
    '--qa-plan', copyQaPlan(mainRoot),
    '--request-file', writeRequestFile(mainRoot, 'TC81200_1'),
    '--legacy-plan',
    ...extras,
  ]
}

export function proseArgv(mainRoot, extras = []) {
  return [
    'FEAT-SYN',
    '--env', 'pq2sm',
    '--automation-user', 'tqmsuser',
    '--qa-plan', copyQaPlan(mainRoot, QA_PLAN_FOLDER_FILTER),
    '--request-file', writeRequestFile(
      mainRoot,
      'add a folder-filter suite that creates a new spec',
    ),
    '--legacy-plan',
    ...extras,
  ]
}

export function pipelineEnv({ mainRoot, origin } = {}) {
  return {
    ...process.env,
    QA_SKILLS_MAIN_ROOT: mainRoot,
    WEB_DOSSIER_ROOT: origin?.originRoot || SQL_VIEW_CHECKOUT,
    ...(origin ? { QA_WDIO_WORKTREE: origin.worktreePath } : {}),
    TEST_SPAWN_OUTPUT_MODE: '',
  }
}

export function isSpawnStdout(result) {
  return Boolean(result?.spawn) || /SPAWN_MANIFEST:/.test(String(result?.stdout ?? ''))
}

export function spawnManifestPath(stdout) {
  const match = String(stdout ?? '').match(/SPAWN_MANIFEST:\s+(\S+)/)
  return match ? match[1] : ''
}

export async function throughAnalyze({ runSkill, argv, env, draft }) {
  const first = await runSkill({ argv, env })
  if (isSpawnStdout(first)) {
    await writeDraft(first.runDir, draft)
    return runSkill({
      argv: [
        argv[0],
        '--resume',
        '--run-id', first.runId,
        ...(argv.includes('--legacy-plan') ? ['--legacy-plan'] : []),
      ],
      env,
    })
  }
  return first
}

export { PQ2SM_URL }
