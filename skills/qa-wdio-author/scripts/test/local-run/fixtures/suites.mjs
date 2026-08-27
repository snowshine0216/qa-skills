import { loadContractFixture } from '../../contract/loadFixture.mjs'

export const SQL_VIEW_URL =
  'https://mci-pq2sm-dev.hypernow.microstrategy.com/MicroStrategyLibrary/'
export const SYNTHETIC_URL = 'https://library.example.test/MicroStrategyLibrary/'

function primaryUsername(contract) {
  const roles = Array.isArray(contract?.user_roles) ? contract.user_roles : []
  const primary = roles.find((row) => row?.role === 'primary')
  return String(primary?.username ?? '')
}

function suiteFrom({ fixture, baseUrl }) {
  const contract = loadContractFixture(fixture)
  return {
    contract,
    baseUrl,
    username: primaryUsername(contract),
    caseIds: [...contract.local_command.case_ids],
    configPath: contract.config_path,
    specPath: contract.spec_paths[0],
    base: contract.base,
    head: contract.head,
  }
}

export function localRunSuites() {
  return {
    sqlView: suiteFrom({ fixture: 'tc-shape', baseUrl: SQL_VIEW_URL }),
    synthetic: suiteFrom({ fixture: 'synthetic-release', baseUrl: SYNTHETIC_URL }),
  }
}
