import { describe, it, expect } from 'vitest'
import { ciErrors } from '../../lib/contract/validateIdentity.mjs'

const BASE = 'm2021'
const HEAD = 'codex/bcin-1140-custom-app-visualization-settings'
const SCRIPT = 'libraryTest/Jenkinsfile_web.groovy'
const CONFIG_ERROR = 'ci.config_file must be a trailing path of config_path (relative to the CI config root)'

const ciRow = (configFile) => ({ config_file: configFile, script_path: SCRIPT, base: BASE, head: HEAD })
const errorsFor = (configPath, configFile) => ciErrors(ciRow(configFile), configPath, BASE, HEAD)

describe('ciErrors config_file (issue #1198)', () => {
  const SUBFOLDER = 'tests/wdio/specs/regression/config/customapp/CustomApp_VisualizationSettings.config.xml'
  const FLAT = 'tests/wdio/specs/regression/config/CustomApp_VisualizationSettings.config.xml'

  it('accepts the basename for a flat config', () => {
    expect(errorsFor(FLAT, 'CustomApp_VisualizationSettings.config.xml')).toEqual([])
  })

  it('still accepts the basename for a subfolder config (Jenkinsfile with a subfolder root)', () => {
    expect(errorsFor(SUBFOLDER, 'CustomApp_VisualizationSettings.config.xml')).toEqual([])
  })

  it('accepts a subfolder-relative config_file such as customapp/<file>', () => {
    expect(errorsFor(SUBFOLDER, 'customapp/CustomApp_VisualizationSettings.config.xml')).toEqual([])
  })

  it('rejects a config_file that is not a trailing path of config_path', () => {
    expect(errorsFor(SUBFOLDER, 'library/CustomApp_VisualizationSettings.config.xml')).toEqual([CONFIG_ERROR])
    expect(errorsFor(SUBFOLDER, 'Other.config.xml')).toEqual([CONFIG_ERROR])
  })

  it('rejects a partial segment match', () => {
    expect(errorsFor(SUBFOLDER, 'app/CustomApp_VisualizationSettings.config.xml')).toEqual([CONFIG_ERROR])
  })

  it('rejects empty, absolute, and parent-relative config_file values', () => {
    expect(errorsFor(SUBFOLDER, '')).toEqual([CONFIG_ERROR])
    expect(errorsFor(SUBFOLDER, `/${SUBFOLDER}`)).toEqual([CONFIG_ERROR])
    expect(errorsFor(SUBFOLDER, '../customapp/CustomApp_VisualizationSettings.config.xml')).toEqual([CONFIG_ERROR])
  })

  it('rejects any config_file when config_path is missing', () => {
    expect(errorsFor(undefined, 'CustomApp_VisualizationSettings.config.xml')).toEqual([CONFIG_ERROR])
  })
})
