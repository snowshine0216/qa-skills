// Reader-language view for DerivedElements.tla (BCIN-152, Library report derived elements).
// Flat chart: the screen plus whether the working instance differs from the saved report.
type Vars = Record<string, any>;

const unsaved = (v: Vars) => v.wiDE !== v.savedDE || v.wiKind !== v.savedKind;

const LABEL: Record<string, (v: Vars) => string> = {
  closed: () => "Report closed",
  consume: (v) => (unsaved(v) ? "Consumption, grid shows an unsaved derived element" : "Consumption, grid shows the saved report"),
  authorData: (v) => (unsaved(v) ? "Authoring, unsaved derived-element change" : "Authoring, matches the saved report"),
  authorNoData: () => "Authoring, data retrieval paused",
  editor: () => "Derived element editor open",
};

export const state = (v: Vars) => LABEL[v.screen](v);

const CHANGE = "you delete, clear, link or undo a derived element";
const STEP: Record<string, string> = {
  YouOpenSavedReport: "you open the saved report",
  YouReExecuteReport: "you re-execute the report",
  YouEnterAuthoring: "you switch to authoring",
  YouPauseDataRetrieval: "you pause data retrieval",
  YouResumeDataRetrieval: "you resume data retrieval",
  YouLeaveAuthoring: "you go back to consumption without saving",
  YouCloseReport: "you close the report without saving",
  YouSaveReport: "you save the report",
  YouNewDEFromObjectsPanel: "you create or edit a derived element (objects panel or grid)",
  YouNewDEFromGrid: "you create or edit a derived element (objects panel or grid)",
  YouEditDE: "you create or edit a derived element (objects panel or grid)",
  YouNewDEFromGridInConsumption: "you create a derived element from the grid in consumption",
  YouConfirmDE: "you click OK in the editor",
  YouCancelDE: "you cancel the editor",
  YouDeleteOrClearDE: CHANGE,
  YouLinkStandaloneDE: CHANGE,
  YouUndo: CHANGE,
  YouSaveDEAsStandalone: "you save the derived element as a standalone object",
};

export const step = (action: string) => STEP[action] ?? action;

export const group = (v: Vars) =>
  v.screen === "closed" ? "closed" : v.screen === "consume" ? "consume" : "author";

export const colors = { closed: "tan", consume: "blue", author: "orange" };

export const title = "BCIN-152 Library report derived elements";
