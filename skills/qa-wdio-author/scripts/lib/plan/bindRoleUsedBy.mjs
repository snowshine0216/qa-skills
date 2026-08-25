// PURE: Object-binds Used-by column. Ticket 13 is the authority; the plan
// copies these strings and does not derive them from Selected TCs at render time.

export const BIND_ROLE_ORDER = Object.freeze([
  'project',
  'homeDashboard',
  'homeReport',
  'folderDocument',
  'folderReport',
  'folderPath',
])

export const BIND_ROLE_USED_BY = Object.freeze({
  project: 'all TCs',
  homeDashboard: '`[BCED-5250_01]` Home add; `[BCED-5250_05]` privilege Home',
  homeReport: '`[BCED-5250_02]` Home edit',
  folderDocument: '`[BCED-5250_03]` Folder add; `[BCED-5250_05]` privilege Folder',
  folderReport: '`[BCED-5250_04]` Folder edit + Description column',
  folderPath: 'Folder TCs (`openFolderByPath`)',
})
