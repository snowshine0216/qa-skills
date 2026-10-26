import { expect, it } from 'vitest'
import { gitEnvironment } from '../../lib/deploy/gitEnvironment.mjs'

it('returns a new environment without any inherited Git namespace and preserves other entries', () => {
  const environment = Object.freeze({ PATH: '/fixture/bin', HOME: '/fixture/home',
    QA_SKILLS_CODE_ROOT: '/fixture/code', QA_SKILLS_HOME: '/fixture/data',
    GIT_DIR: '/foreign/.git', GIT_WORK_TREE: '/foreign', GIT_INDEX_FILE: '/foreign/index',
    GIT_COMMON_DIR: '/foreign/common', GIT_OBJECT_DIRECTORY: '/foreign/objects',
    GIT_ALTERNATE_OBJECT_DIRECTORIES: '/foreign/alternates', GIT_CONFIG_COUNT: '1',
    GIT_CONFIG_KEY_0: 'core.worktree', GIT_CONFIG_VALUE_0: '/foreign',
    GIT_CONFIG_PARAMETERS: "'commit.gpgsign=true'", GIT_AUTHOR_NAME: 'Caller',
    GIT_COMMITTER_EMAIL: 'caller@example.invalid', GIT_FUTURE_ROUTING: '/foreign/future' })

  expect(gitEnvironment(environment)).toEqual({ PATH: '/fixture/bin', HOME: '/fixture/home',
    QA_SKILLS_CODE_ROOT: '/fixture/code', QA_SKILLS_HOME: '/fixture/data' })
  expect(environment.GIT_DIR).toBe('/foreign/.git')
  expect(gitEnvironment(environment)).not.toBe(environment)
})
