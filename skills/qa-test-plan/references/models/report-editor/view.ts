// Reader-language view for ReportWorkingInstance.tla (base model, Phase 1B).
// Flat chart: where the user is, plus whether the template or filters differ from the saved report.
type Vars = Record<string, any>;

const CONTENT = ["saved", "template", "filter", "carried"];
const tval = (v: Vars, ver: number): number => (CONTENT.includes(v.kind[ver]) ? ver : tval(v, v.parent[ver]));
// The object the instance compares with: the save target, or the source template before a first save (R1).
const target = (v: Vars) => (v.obj === "none" ? v.source : v.obj);
const unsaved = (v: Vars) => tval(v, v.wVer) !== tval(v, v.savedOf[target(v)]);

const editor = (v: Vars) => {
  if (v.retrieval === "paused") return unsaved(v) ? "Editor paused, unsaved change" : "Editor paused, matches saved";
  if (!unsaved(v)) return "Editor live, matches saved";
  return v.xVer === v.wVer ? "Editor live, unsaved change executed" : "Editor live, unsaved change not executed";
};

const LABEL: Record<string, (v: Vars) => string> = {
  closed: () => "Report closed",
  prompt: () => "Prompt dialog open",
  consume: (v) => (unsaved(v) ? "Consumption shows an older definition" : v.vManip ? "Consumption, view changed" : "Consumption, saved report"),
  author: editor,
  confirm: () => "Asked: save your report?",
};

export const state = (v: Vars) => LABEL[v.screen](v);

const STEP: Record<string, string> = {
  YouOpenReport: "you open the report",
  YouOpenTheEditorUrl: "you open the editor URL",
  YouCreateAReportFromATemplate: "you create a report from a template",
  YouAnswerThePrompts: "you answer the prompts",
  YouCancelThePrompts: "you cancel the prompts",
  YouChangeTheViewInConsumption: "you sort, page or filter in consumption",
  YouResetTheReport: "you reset the report",
  YouRepromptInConsumption: "you re-prompt",
  YouLeaveConsumption: "you leave the report",
  YouClickEdit: "you click Edit",
  YouResumeDataRetrieval: "you resume data retrieval",
  YouPauseDataRetrieval: "you pause data retrieval",
  YouAddToTheTemplate: "you change the template or a filter",
  YouRemoveOrMoveATemplateObject: "you change the template or a filter",
  YouEditAFilter: "you change the template or a filter",
  YouUndo: "you undo or redo",
  YouRedo: "you undo or redo",
  YouReExecuteInTheEditor: "you re-execute",
  YouRepromptInTheEditor: "you re-prompt",
  YouSave: "you save or save as",
  YouSaveAs: "you save or save as",
  YouCloseTheEditor: "you close the editor or click Home",
  YouLeaveByBrowserBackOrReload: "you press Back, reload or close the tab",
  YouChooseDontSave: "you choose Don't Save",
  YouChooseSave: "you choose Save",
  YouChooseCancel: "you choose Cancel",
  YourSessionTimesOut: "your session times out and you log in again",
};

// Hidden in the chart (still checked by TLC): Cancel in the save dialog or the prompt returns to where you were,
// leaving consumption is a reset every consumption state has, and a session timeout lands in "Editor paused".
const HIDDEN = new Set(["YouChooseCancel", "YouCancelThePrompts", "YouLeaveConsumption", "YourSessionTimesOut"]);
export const step = (action: string) => (HIDDEN.has(action) ? null : STEP[action] ?? action);

export const group = (v: Vars) => (v.screen === "author" || v.screen === "confirm" ? "editor" : v.screen === "closed" ? "closed" : "consume");
export const colors = { closed: "tan", consume: "blue", editor: "orange" };
export const title = "Library report working instance (base model)";
