// PURE: locked Tracer five. Approve-as-written. Do not search qa_plan_final.md
// for scenario-01 tokens — the live BCED-5250 plan does not contain them.

const freezeRow = (row) => Object.freeze({
  ...row,
  bindRoles: Object.freeze([...row.bindRoles]),
})

export const TRACER_TCS = Object.freeze([
  freezeRow({
    prefix: '[BCED-5250_01]',
    xmlId: 'BCED-5250_01',
    maps: 'scenario-01 P0',
    spec: 'ItemInfo_Description.spec.js',
    user: 'eligible',
    bindRoles: ['homeDashboard'],
    why: 'Home add Dashboard description; Authoring stays closed',
  }),
  freezeRow({
    prefix: '[BCED-5250_02]',
    xmlId: 'BCED-5250_02',
    maps: 'scenario-08 P0',
    spec: 'ItemInfo_Description.spec.js',
    user: 'eligible',
    bindRoles: ['homeReport'],
    why: 'Home edit Report description',
  }),
  freezeRow({
    prefix: '[BCED-5250_03]',
    xmlId: 'BCED-5250_03',
    maps: 'scenario-09 P0',
    spec: 'ItemInfo_Description.spec.js',
    user: 'eligible',
    bindRoles: ['folderDocument', 'folderPath'],
    why: 'Folder add Document description',
  }),
  freezeRow({
    prefix: '[BCED-5250_04]',
    xmlId: 'BCED-5250_04',
    maps: 'scenario-04 P0',
    spec: 'ItemInfo_Description.spec.js',
    user: 'eligible',
    bindRoles: ['folderReport', 'folderPath'],
    why: 'Folder edit Report description + Description column refresh',
  }),
  freezeRow({
    prefix: '[BCED-5250_05]',
    xmlId: 'BCED-5250_05',
    maps: 'scenario-26 P0',
    spec: 'ItemInfo_Description_Privilege.spec.js',
    user: 'ineligible',
    bindRoles: ['homeDashboard', 'folderDocument', 'folderPath'],
    why: 'Hide Add/Edit description (and Home Rename). QBT blocked (user missing); still author',
  }),
])
