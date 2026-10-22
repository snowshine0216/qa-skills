export const v3CampaignName = (campaign) => campaign?.scenario_titles?.filter(Boolean).join('; ')
  || 'Unavailable — the coverage contract did not supply the full case name.'

export function v3FindingScenarios(scenarios, manifest) {
  return scenarios.map((scenario) => {
    const unit = manifest.execution_units.find((row) => row.unit_id === scenario.id)
    const campaign = manifest.campaigns.find((row) => row.id === unit?.campaign_id)
    return { ...scenario, title: v3CampaignName(campaign),
      prerequisites: campaign?.required_initial_state ?? scenario.prerequisites ?? [],
      object_names: scenario.object_names ?? campaign?.object_names ?? [] }
  })
}
