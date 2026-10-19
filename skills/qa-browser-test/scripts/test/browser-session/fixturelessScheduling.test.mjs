import { expect, it } from 'vitest'
import { selectRequiredLibraryUnits } from '../../lib/browser-session/requiredLibraryScheduling.mjs'
import { planV3PoolLaunches } from '../../lib/coverage-contract/v3PoolSelection.mjs'
import { deriveLaneSessionName } from '../../lib/browser-session/sessionName.mjs'

const unit = (n) => ({ id: `scenario-0${n}--Library-Report--authoring` })
const sources = ['fixture_name', 'fixture', 'v3', 'frozen', 'required_objects', 'checks']

function resources(source, values) {
  const units = values.map((value, index) => ({ ...unit(index + 1),
    ...(source === 'fixture_name' ? { fixture_name: value } : {}),
    ...(source === 'fixture' ? { fixture: value } : {}),
    ...(source === 'v3' ? { v3: { fixture: value } } : {}),
    ...(source === 'required_objects' ? { required_objects: [value] } : {}),
  }))
  const manifest = {
    execution_units: source === 'frozen' ? units.map((row, index) => ({ ...row, fixture: values[index] })) : [],
    checks: source === 'checks' ? units.map((row, index) => ({ unit_id: row.id, fixture_name: values[index] })) : [],
  }
  return { units, manifest }
}

const cases = sources.flatMap((source) => [false, true].map((active) => ({ source, active })))
it.each(cases)('$source ignores absence across active=$active reservations', ({ source, active }) => {
  for (const absence of ['(none)', ' (none) ', '', null, undefined]) {
    const { units, manifest } = resources(source, [absence, absence])
    const pending = active ? units.slice(1) : units
    expect(selectRequiredLibraryUnits(pending, { manifest, active: active ? units.slice(0, 1) : [] })).toEqual(pending)
  }
})

it.each(cases)('$source excludes named shared fixtures across active=$active reservations', ({ source, active }) => {
  const { units, manifest } = resources(source, ['shared-report', 'shared-report'])
  expect(selectRequiredLibraryUnits(active ? units.slice(1) : units, {
    manifest, active: active ? units.slice(0, 1) : [],
  })).toEqual(active ? [] : units.slice(0, 1))
  const distinct = resources(source, ['report-a', 'report-b'])
  expect(selectRequiredLibraryUnits(distinct.units, { manifest: distinct.manifest })).toEqual(distinct.units)
  expect(selectRequiredLibraryUnits(distinct.units.slice(1), {
    manifest: distinct.manifest, active: distinct.units.slice(0, 1),
  })).toEqual(distinct.units.slice(1))
})

it.each(['none', '(NONE)', 'report (none)', { name: 'shared-report' }, { object_id: 'shared-report' }, { id: 'shared-report' }])(
  'preserves named resource identity %j without broader absence aliases', (name) => {
    const { units, manifest } = resources('fixture', [name, name])
    expect(selectRequiredLibraryUnits(units, { manifest })).toEqual(units.slice(0, 1))
  },
)

it('retains same-lane exclusion and explicit limits for fixtureless units', () => {
  const units = [unit(1), unit(6), unit(2), unit(3)].map((row) => ({ ...row, fixture: '(none)' }))
  expect(selectRequiredLibraryUnits(units, { limit: 2 })).toEqual([units[0], units[2]])
  expect(selectRequiredLibraryUnits(units.slice(1), { active: units.slice(0, 1) })).toEqual(units.slice(2))
})

it('retains producer-account conflicts for fixtureless units', () => {
  expect(() => selectRequiredLibraryUnits([{ ...unit(2), fixture: '(none)', producer_account_username: 'ai-admin-1' }]))
    .toThrow(/SETUP_BLOCKED.*PRODUCER_ACCOUNT_CONFLICT/)
})

it('keeps v3 campaign affinity with fixtureless active and pending reservations', () => {
  const campaigns = [{ id: 'CMP-1' }, { id: 'CMP-2' }, { id: 'CMP-3' }]
  const units = campaigns.map((campaign) => ({ unit_id: `${campaign.id}:master`,
    campaign_id: campaign.id, surface: 'Library-Report', fixture: '(none)' }))
  const scenarios = units.map((row) => ({ id: row.unit_id, v3: { fixture: '(none)' } }))
  const result = planV3PoolLaunches({ runDir: '/tmp/fixtureless', selected: scenarios.slice(1), scenarios,
    manifest: { campaigns, execution_units: units }, envInfo: { library_execution_policy: 'required-five-ai-admin-v1' },
    events: [{ kind: 'scenario_start', id: scenarios[0].id, attempt: 1 }],
    dispatches: [{ unit_id: scenarios[0].id, generation: 1,
      session: deriveLaneSessionName('/tmp/fixtureless', 1), account_username: 'ai-admin-1' }],
    laneLimit: 5 })
  expect(result.launches.map((row) => row.id)).toEqual(['CMP-2:master', 'CMP-3:master'])
  expect(result.laneNumbers).toEqual([2, 3])
  expect(result.reservations).toMatchObject([{ lane: 1, username: 'ai-admin-1' }])
})
