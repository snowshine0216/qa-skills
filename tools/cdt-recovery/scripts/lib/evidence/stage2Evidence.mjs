const HASH = /^[a-f0-9]{64}$/
const DESTINATIONS = ['statistics', 'origins', 'changes', 'investigation']
const REQUIRED_RELEASES = ['25.11', '25.12']

const fail = message => { throw new Error(`Incomplete Stage 2 evidence: ${message}`) }
const exactMembers = (left, right) => JSON.stringify([...(left ?? [])].toSorted())
  === JSON.stringify([...(right ?? [])].toSorted())

function validateIdentity(evidence, expectedId) {
  if (evidence?.schema !== 'cdt-stage2-journey/v1') fail('unsupported journey schema')
  if (evidence.journeyId !== expectedId) fail(`journey ID ${evidence.journeyId} does not match ${expectedId}`)
  if (!Array.isArray(evidence.actions) || evidence.actions.length === 0
    || evidence.actions.some(row => !row?.action || row.result !== 'observed')) {
    fail('journey actions and results were not recorded')
  }
}

function validateStatistics(value) {
  if (value?.selectedSplit !== 'regression') fail('Statistics split was not changed to regression')
  if (!value.before?.population || value.before.population !== value.after?.population) {
    fail('Statistics population was not retained')
  }
  if (!Array.isArray(value.before.drawerMemberIds) || value.before.drawerMemberIds.length === 0
    || !exactMembers(value.before.drawerMemberIds, value.after?.drawerMemberIds)) {
    fail('Statistics drawer population was not retained')
  }
  if (value.retained !== true) fail('Statistics retained state was not observed')
}

function validateNavigation(value) {
  if (!DESTINATIONS.every(destination => value?.visited?.includes(destination))) {
    fail('all four destinations were not visited')
  }
  if (value.keyboardActivated !== true) fail('keyboard navigation was not observed')
  if (value.backForwardRoundTrip !== true) fail('back/forward navigation was not observed')
}

function validateLayout(value, viewport) {
  if (value?.viewport?.width !== viewport.width || value?.viewport?.height !== viewport.height) {
    fail('viewport identity does not match Playwright project')
  }
  if (value.documentOverflow !== false) fail('document overflow was observed')
  if (value.bodyOverflow !== false) fail('body overflow was observed')
  if (value.matrixLocalScroll !== true) fail('matrix local scroll was not observed')
}

function validateAssets(value) {
  const valid = row => typeof row?.path === 'string' && HASH.test(row.sha256 ?? '')
  if (value?.index?.path !== '/' || !valid(value.index)) fail('served index identity is missing')
  if (!value.scripts?.some(valid)) fail('served JavaScript identity is missing')
  if (!value.styles?.some(valid)) fail('served CSS identity is missing')
}

function validateFutureLayout(value) {
  if (value?.source !== 'frozen-reference' || !HASH.test(value.sha256 ?? '')) {
    fail('future layout is not bound to the frozen reference')
  }
  if (value.currentProductionC !== false || value.nodeLabels?.length !== 6) {
    fail('future layout was represented as current production evidence')
  }
}

function validateDossier(value) {
  if (value?.opened !== true || !value.selectedCaseKey) fail('dossier claim lacks an opened case')
  if (value.bannerVisible !== true || value.chainStepCount !== 0) {
    fail('dossier-not-collected state was not observed')
  }
}

function validateDrawer(value) {
  if (value?.closeUnobscured !== true || value.closeClicked !== true || value.focusReturnedTo !== 'unknown') {
    fail('unknown drawer was not closed accessibly with focus restored')
  }
  if (value.viewportContained !== true || value.localScroll !== true) {
    fail('unknown drawer was not contained with local scroll')
  }
  if (!Number.isFinite(value.closeButtonBox?.y) || value.closeButtonBox.y < 0) {
    fail('unknown drawer Close control was outside the viewport')
  }
}

function validateOrigins(value) {
  if (value?.reportBuild !== '25.12') fail('reportBuild 25.12 was not selected')
  const releases = value.featureInventories?.map(row => row.release) ?? []
  if (!REQUIRED_RELEASES.every(release => releases.includes(release))) {
    fail('independent Feature 25.11 and 25.12 inventories were not observed')
  }
  const validInventory = value.featureInventories.every(row =>
    Number.isInteger(row.featureCount) && row.featureCount >= 0 && typeof row.bundleVersion === 'string')
  if (!validInventory) fail('Feature inventory identity is incomplete')
  if (!Number.isInteger(value.reportBuildPopulation) || value.reportBuildPopulation < 0
    || value.reportBuildRetained !== true || value.customerPopulationRetained !== true) {
    fail('customer report-build population was not independently retained')
  }
}

function validateBucketMembers(rows) {
  for (const bucket of ['earlier-release', 'unknown']) {
    const row = rows?.find(item => item.bucket === bucket)
    if (!row || !Array.isArray(row.apiMemberIds) || !Array.isArray(row.uiMemberIds)
      || row.context == null || row.apiCount !== row.apiMemberIds.length) {
      fail(`${bucket} UI/API members were not captured`)
    }
    if (!exactMembers(row.apiMemberIds, row.uiMemberIds)) fail(`${bucket} UI members do not match API members`)
  }
  if (!(rows.find(row => row.bucket === 'earlier-release')?.apiMemberIds?.length > 0)) {
    fail('earlier-release has no member to open')
  }
}

function validateMatrix(value) {
  if (value?.selected !== true || value.reportBuild !== '25.12' || !value.sourceRelease) {
    fail('matrix cell selection was not observed')
  }
  if (value.context == null || value.apiCount !== value.apiMemberIds?.length
    || !exactMembers(value.apiMemberIds, value.uiMemberIds)) fail('matrix UI members do not match API members')
}

export function validateStage2JourneyEvidence({ evidence, journeyId, viewport }) {
  validateIdentity(evidence, journeyId)
  validateLayout(evidence.layout, viewport)
  validateAssets(evidence.servedAssets)
  validateFutureLayout(evidence.futureLayout)
  if (journeyId.startsWith('S2-NAVIGATION-PARITY')) {
    validateStatistics(evidence.statistics)
    validateNavigation(evidence.navigation)
  } else {
    validateOrigins(evidence.origins); validateBucketMembers(evidence.buckets)
    validateMatrix(evidence.matrix); validateDossier(evidence.dossier); validateDrawer(evidence.drawer)
  }
  return evidence
}
