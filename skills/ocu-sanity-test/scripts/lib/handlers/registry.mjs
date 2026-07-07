import { importAirlineSampleData } from './importAirlineSampleData.mjs'
import { dragToVisualization } from './dragToVisualization.mjs'
import { addAutoNarratives } from './addAutoNarratives.mjs'
import { verifyExport } from './verifyExport.mjs'
import { cleanupRunObjects } from './cleanupRunObjects.mjs'
import { saveObject } from './saveObject.mjs'
import { dashboardFilter } from './dashboardFilter.mjs'
import { reopenObject } from './reopenObject.mjs'
import { createBookmark } from './createBookmark.mjs'
import { ensureLoggedIn } from './ensureLoggedIn.mjs'
import { createBlankReport } from './createBlankReport.mjs'
import { selectProject } from './selectProject.mjs'
import { addObjectToRows } from './addObjectToRows.mjs'
import { resumeDataRetrieval } from './resumeDataRetrieval.mjs'
import { biWebLogin } from './biWebLogin.mjs'
import { biWebOpenObject } from './biWebOpenObject.mjs'
import { mobileAdminCheck } from './mobileAdminCheck.mjs'
import { detectCatchErrorIntake } from './detectCatchErrorIntake.mjs'

export const HANDLERS = {
  importAirlineSampleData,
  dragToVisualization,
  addAutoNarratives,
  verifyExport,
  cleanupRunObjects,
  saveObject,
  dashboardFilter,
  reopenObject,
  createBookmark,
  ensureLoggedIn,
  createBlankReport,
  selectProject,
  addObjectToRows,
  resumeDataRetrieval,
  biWebLogin,
  biWebOpenObject,
  mobileAdminCheck,
  detectCatchErrorIntake,
}
