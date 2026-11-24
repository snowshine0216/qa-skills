--------------------------- MODULE DerivedElementsOnBase ---------------------------
(***************************************************************************)
(* B3 sanity check (not proof): BCIN-152 derived elements (DE) written as  *)
(* a feature module on the base model. Feature citations reuse the Phase 0 *)
(* blind sources (R = r1 requirements, J = Jira description; see           *)
(* ../../2026-11-23-formal-coverage-phase0/t01-model/DerivedElements.tla). *)
(* The feature adds no template, execute, save, undo or close logic: those *)
(* come from the base, so their interleavings with DE actions are free.    *)
(***************************************************************************)
EXTENDS ReportWorkingInstance

\* Feature state lives in the base's ext record:
\*   ext.modal       the DE editor dialog is open (R:21, R:16); base actions wait while it is
\*   ext.de          per version: what a DE edit set there ("inherit" = unchanged from the parent)
\*   ext.reached     probe: a DE was confirmed while an unsaved template change was executed
\*   ext.reachedEdit probe: the same, where the unsaved change is an editor template edit
RECURSIVE DE(_)
DE(v) == IF ext.de[v] # "inherit" THEN ext.de[v] ELSE DE(parent[v])

\* Inference (as Phase 0): the saved report starts with no DE. Bound in the cfg: ExtInit <- DEExtInit.
DEExtInit == {[modal |-> FALSE, de |-> [v \in Vers |-> IF v = 1 THEN "none" ELSE "inherit"],
               reached |-> FALSE, reachedEdit |-> FALSE]}

\* R:19, R:46: DE entry (report objects, dropzone, grid) only in authoring with data retrieval on.
YouOpenTheDEEditor == Live /\ ~ext.modal /\ ext' = [ext EXCEPT !.modal = TRUE] /\ FeatureOverlay

\* R:21: OK applies the DE to the working instance. Inference: an undoable edit that runs with data on.
YouClickOKInTheDEEditor ==
  /\ ext.modal /\ FeatureEdit
  /\ ext' = [ext EXCEPT !.modal = FALSE, !.de[NewVer] = "embedded",
                        !.reached = @ \/ ExecutedUnsavedTemplate,
                        !.reachedEdit = @ \/ (ExecutedUnsavedTemplate /\ kind[TVal(wVer)] = "template")]

YouCancelTheDEEditor == ext.modal /\ ext' = [ext EXCEPT !.modal = FALSE] /\ FeatureOverlay

\* R:21 delete/clear removes the DE from the working instance.
YouDeleteTheDE ==
  /\ ~ext.modal /\ DE(wVer) = "embedded" /\ FeatureEdit
  /\ ext' = [ext EXCEPT !.de[NewVer] = "none"]

Next == BaseNext \/ YouOpenTheDEEditor \/ YouClickOKInTheDEEditor \/ YouCancelTheDEEditor \/ YouDeleteTheDE
Spec == Init /\ [][Next]_allVars

\* Reachability probes, not rules: they are meant to break. The shortest path is the escape path
\* (unsaved template change -> execute -> create DE) that the Phase 0 feature-only model could not reach.
REACH_DE_AFTER_EXECUTED_UNSAVED_TEMPLATE == ~ext.reached
REACH_DE_AFTER_EXECUTED_TEMPLATE_EDIT == ~ext.reachedEdit

\* Feature rule (Phase 0 INV_2, restated on the base): consumption never shows an unsaved DE.
INV_DE_CONSUME == screen = "consume" => DE(wVer) = DE(Saved)

ChartViewDE == <<ChartView, ext.modal, DE(wVer) = DE(Saved), ext.reached, ExecutedUnsavedTemplate>>
=============================================================================
