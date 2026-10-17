export function compactDraft({ artifactOnly = false, ...overrides } = {}) {
  const sections = {
    Environment: 'https://tec-l-1183620.labs.microstrategy.com/MicroStrategyLibrary\nProject: MicroStrategy Tutorial\nLibrary: 11.6.0700.00397J | iServer: 11.6.0700.00500',
    [artifactOnly ? 'In-house reproduction decision' : 'Steps to reproduce']: artifactOnly
      ? 'Skipped for configuration evidence; review the captured request instead.'
      : '1. Open the Revenue grid and apply the filter.\n2. Compare the information window with the initial state.',
    'Actual vs. expected result': 'Actual: the information window stays empty.\nExpected: the window displays the selected revenue data.',
    'Code-path finding': 'The widgets/InfoWindow.js bindSelectedRow path leaves the checked information window empty instead of displaying the selected Revenue row.',
    'Assessment and next action': 'This is not a proven regression. No equivalent prior Library build was checked. Visualization Engineering should validate both endpoints and displayed data; full refresh remains unverified.\n1. Confirm the supported update method and add a controlled test.',
  }
  return [overrides.title ?? '## ISSUE-1 — Revenue information window',
    overrides.summary ?? (artifactOnly
      ? 'Live reproduction was skipped for artifact review. This is not a proven regression.'
      : 'Reproduced on the Revenue grid: the information window stays empty. This is not a proven regression.'),
    ...Object.entries({ ...sections, ...overrides.sections }).flatMap(([title, body]) => [`### ${title}`, body]),
  ].join('\n\n')
}
