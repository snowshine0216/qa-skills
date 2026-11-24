// Reader view for DerivedElementsOnBase.tla: the base labels plus the derived-element state.
import { state as baseState, step as baseStep, group as baseGroup, colors as baseColors } from "./view.ts";
type Vars = Record<string, any>;

const de = (v: Vars, ver: number): string => (v.ext.de[ver] !== "inherit" ? v.ext.de[ver] : de(v, v.parent[ver]));
const unsavedDE = (v: Vars) => de(v, v.wVer) !== de(v, v.savedOf[v.obj === "none" ? v.source : v.obj]);

export const state = (v: Vars) => {
  if (v.ext.modal) return baseState(v).replace(/^Editor live, /, "DE editor open over ");
  return unsavedDE(v) ? baseState(v) + ", unsaved DE" : baseState(v);
};

const STEP: Record<string, string> = {
  YouOpenTheDEEditor: "you start creating or editing a derived element",
  YouClickOKInTheDEEditor: "you click OK in the DE editor",
  YouCancelTheDEEditor: "you cancel the DE editor",
  YouDeleteTheDE: "you delete the derived element",
};
export const step = (action: string, from: Vars, to: Vars) => (action in STEP ? STEP[action] : baseStep(action));
export const group = baseGroup;
export const colors = baseColors;
export const title = "BCIN-152 derived elements on the report working-instance base model";
