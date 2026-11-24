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

\* Feature state lives in the base's ext record (base actions leave it alone and wait while ext.modal):
\*   ext.modal   the DE editor dialog is open (R:21, R:16)
\*   ext.de      per version: what a DE edit set there ("inherit" = unchanged from the parent version)
\*   ext.reached reachability probe: a DE was confirmed while an unsaved template change was executed

RECURSIVE DE(_)
DE(v) == IF ext.de[v] # "inherit" THEN ext.de[v] ELSE DE(parent[v])

\* Inference (as Phase 0): the saved report starts with no DE. Bound in the cfg: ExtInit <- DEExtInit.
DEExtInit == {[modal |-> FALSE, de |-> [v \in Vers |-> IF v = 1 THEN "none" ELSE "inherit"], reached |-> FALSE, reachedEdit |-> FALSE]}

\* R:19, R:46: DE entry (report objects, dropzone, grid) only in authoring with data retrieval on.
YouOpenTheDEEditor ==
  /\ Live
  /\ ~ext.modal /\ ext' = [ext EXCEPT !.modal = TRUE] /\ UNCHANGED baseVars

\* R:21: OK applies the DE to the working instance. Inference: it is an undoable edit and, with
\* data on, the grid re-executes, like any base template edit (base S32, S38).
YouClickOKInTheDEEditor ==
  /\ ext.modal /\ Alloc("feature")
  /\ ext' = [ext EXCEPT !.modal = FALSE, !.de[NewVer] = "embedded", !.reached = @ \/ ExecutedUnsavedTemplate,
                 !.reachedEdit = @ \/ (ExecutedUnsavedTemplate /\ kind[TVal(wVer)] = "template")]
  /\ undoS' = Push(undoS, wVer) /\ redoS' = <<>> /\ dirty' = TRUE /\ xVer' = NewVer
  /\ UNCHANGED <<screen, promptFrom, retrieval, obj, savedOf, entry, entryVer, entryManip, startVer, vManip, silentLoss>>

YouCancelTheDEEditor ==
  /\ ext.modal /\ ext' = [ext EXCEPT !.modal = FALSE] /\ UNCHANGED baseVars

\* R:21 delete/clear removes the DE from the working instance.
YouDeleteTheDE ==
  /\ screen = "author" /\ ~ext.modal /\ DE(wVer) = "embedded" /\ Alloc("feature")
  /\ ext' = [ext EXCEPT !.de[NewVer] = "none"]
  /\ undoS' = Push(undoS, wVer) /\ redoS' = <<>> /\ dirty' = TRUE
  /\ xVer' = IF retrieval = "on" THEN NewVer ELSE xVer
  /\ UNCHANGED <<screen, promptFrom, retrieval, obj, savedOf, entry, entryVer, entryManip, startVer, vManip, silentLoss>>

Next ==
  \/ BaseNext
  \/ YouOpenTheDEEditor \/ YouClickOKInTheDEEditor \/ YouCancelTheDEEditor \/ YouDeleteTheDE

Spec == Init /\ [][Next]_allVars

\* Reachability probe, not a rule: it is meant to break. Its shortest path is the escape path
\* (unsaved template edit -> execute -> create DE) that the Phase 0 feature-only model could not reach.
REACH_DE_AFTER_EXECUTED_UNSAVED_TEMPLATE == ~ext.reached

\* Feature rule (Phase 0 INV_2, restated on the base): consumption never shows an unsaved DE.
\* Narrower probe: the unsaved change is an editor template edit (the exact BCFR-6858 shape).
REACH_DE_AFTER_EXECUTED_TEMPLATE_EDIT == ~ext.reachedEdit

INV_DE_CONSUME == screen = "consume" => DE(wVer) = DE(Saved)

ChartViewDE == <<ChartView, ext.modal, DE(wVer) = DE(Saved), ext.reached, ExecutedUnsavedTemplate>>
=============================================================================
