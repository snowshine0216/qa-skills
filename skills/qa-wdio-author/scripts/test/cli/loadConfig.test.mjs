import { describe, it, expect } from 'vitest'
import { loadAuthorConfig } from '../../lib/cli/loadConfig.mjs'

const U6BTX = 'https://mci-u6btx-dev.hypernow.microstrategy.com/MicroStrategyLibrary/'
const PQ2SM = 'https://mci-pq2sm-dev.hypernow.microstrategy.com/MicroStrategyLibrary/'

describe('loadAuthorConfig', () => {
  it('loads production aliases from config/environments.json', () => {
    const config = loadAuthorConfig()
    expect(config.environments.u6btx).toBe(U6BTX)
    expect(config.environments.pq2sm).toBe(PQ2SM)
    expect(config.defaults.default_env_alias).toBe('u6btx')
  })

  it('exposes repository and CI defaults from config/defaults.json', () => {
    const config = loadAuthorConfig()
    expect(config.defaults.repository).toBe('mstr-kiai/web-dossier')
    expect(config.defaults.base_branch).toBe('m2021')
    expect(config.defaults.ci_label).toBe('web_dossier_ci')
    expect(config.defaults.ci_script_path).toBe('libraryTest/Jenkinsfile_web.groovy')
  })
})
