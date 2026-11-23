---------------------------- MODULE DerivedElements ----------------------------
(***************************************************************************)
(* BCIN-152: Library report derived elements (DE), one report working      *)
(* instance. Sources (all under t01-blind/sources/):                        *)
(*   R = bcin-152-r1-requirements.md   (line numbers "R:<n>")               *)
(*   J = jira-BCIN-152-description.md  (line numbers "J:<n>")               *)
(* The working instance holds at most one DE (finite-domain simplification).*)
(***************************************************************************)
EXTENDS Naturals

CONSTANT JiraGridDEInConsumption
  \* J:65-67 says DE from the grid "should be handled in consumption mode" and not saved.
  \* R:19 (O1) and R:47 put consumption-mode creation out of scope and say the owner
  \* corrections supersede J1. FALSE = O1 reading (the approved plan); TRUE = Jira reading.
CONSTANT Kinds
  \* J:21-23; R:46 "List/Calculation/single-condition Filter". The cfg binds it to {"List","Filter"}:
  \* Calculation behaves like List in this model, and the chart budget is 500 states.

Bindings == {"none", "embedded", "linked"}    \* R:21 Link replaces the report binding with a standalone object
NoKind   == "-"
Screens  == {"closed", "consume", "authorData", "authorNoData", "editor"}
  \* "consume"/"authorData": R:19, R:46 (authoring -> data retrieval; consumption reads saved results)
  \* "authorNoData": Inference: authoring with data retrieval paused; R:46 "unless explicitly checking an unavailable mode"
  \* "editor": the DE dialog, R:21 (derived-elements-dialog.tsx), R:16 (Figma mocks)

VARIABLES
  screen,      \* what the user is looking at (R:19, R:46)
  editorFrom,  \* screen the DE editor was opened from (R:19 "create DE ... only in Library authoring -> data retrieval")
  wiDE,        \* DE binding in the working instance (R:21 Link/Clear; R:53 working instance)
  wiKind,      \* its kind (J:21-23)
  savedDE,     \* DE binding in the saved report definition (R:46 "report persistence"; J:70)
  savedKind,   \* kind in the saved definition
  savedIncl,   \* Filter includeIndividual as persisted. R:22 (G2): Add creates a local Filter with includeIndividual=true;
               \* R:21-22: the Library adapter sets it to false when it persists a new Filter.
  stdObj,      \* a standalone DE object exists (R:21 standalone Save As creates a reusable object)
  stdEver,     \* ghost: a standalone object was ever created (for INV_5, R:21)
  undo         \* Inference: one-level undo snapshot of the working-instance DE; [none |-> TRUE] when empty

vars == <<screen, editorFrom, wiDE, wiKind, savedDE, savedKind, savedIncl,
          stdObj, stdEver, undo>>
wi   == <<wiDE, wiKind>>
saved == <<savedDE, savedKind, savedIncl>>

Empty    == [none |-> TRUE]
Snapshot == [none |-> FALSE, de |-> wiDE, kind |-> wiKind]
Authoring == screen \in {"authorData", "authorNoData"}

TypeOK ==
  /\ screen \in Screens
  /\ editorFrom \in {"none", "authorData", "authorNoData", "consume"}
  /\ wiDE \in Bindings /\ savedDE \in Bindings
  /\ wiKind \in Kinds \cup {NoKind} /\ savedKind \in Kinds \cup {NoKind}
  /\ savedIncl \in BOOLEAN
  /\ stdObj \in BOOLEAN /\ stdEver \in BOOLEAN

\* Inference: the report starts closed, saved with no DE, no standalone object.
Init ==
  /\ screen = "closed" /\ editorFrom = "none"
  /\ wiDE = "none" /\ wiKind = NoKind
  /\ savedDE = "none" /\ savedKind = NoKind /\ savedIncl = FALSE
  /\ stdObj = FALSE /\ stdEver = FALSE
  /\ undo = Empty

LoadSaved == wiDE' = savedDE /\ wiKind' = savedKind

-----------------------------------------------------------------------------
\* Session actions

\* Inference: open a saved report; it executes in consumption and shows the saved definition (R:46 "read/export saved results").
YouOpenSavedReport ==
  /\ screen = "closed"
  /\ screen' = "consume" /\ LoadSaved /\ undo' = Empty
  /\ UNCHANGED <<editorFrom, savedDE, savedKind, savedIncl, stdObj, stdEver>>

\* J:67 "upon re-execution we revert back to the original state".
YouReExecuteReport ==
  /\ screen = "consume"
  /\ LoadSaved /\ undo' = Empty
  /\ UNCHANGED <<screen, editorFrom, savedDE, savedKind, savedIncl, stdObj, stdEver>>

\* R:19 "Library authoring -> data retrieval". Inference: authoring opens with data retrieval on.
YouEnterAuthoring ==
  /\ screen = "consume"
  /\ screen' = "authorData"
  /\ UNCHANGED <<editorFrom, wi, saved, stdObj, stdEver, undo>>

\* Inference: authoring has a pause/resume data retrieval toggle (R:46 "unless explicitly checking an unavailable mode").
YouPauseDataRetrieval ==
  /\ screen = "authorData"
  /\ screen' = "authorNoData"
  /\ UNCHANGED <<editorFrom, wi, saved, stdObj, stdEver, undo>>

YouResumeDataRetrieval ==
  /\ screen = "authorNoData"
  /\ screen' = "authorData"
  /\ UNCHANGED <<editorFrom, wi, saved, stdObj, stdEver, undo>>

\* Inference: leaving authoring returns to consumption and keeps the working instance as it is
\* (R:34 Q5: "re-entry behavior, recovery/unsaved-close contracts" are unresolved).
\* Inference: the undo history belongs to the authoring session and is dropped on leaving it.
YouLeaveAuthoring ==
  /\ Authoring
  /\ screen' = "consume" /\ undo' = Empty
  /\ UNCHANGED <<editorFrom, wi, saved, stdObj, stdEver>>

\* Inference: closing without saving discards working-instance changes (R:52 risk "Changes lost"; R:34 Q5 unsaved-close open).
YouCloseReport ==
  /\ screen \in {"consume", "authorData", "authorNoData"}
  /\ screen' = "closed" /\ LoadSaved /\ undo' = Empty
  /\ UNCHANGED <<editorFrom, saved, stdObj, stdEver>>

\* R:46 "report persistence"; J:70 "definition was saved". R:21-22: a new Filter (local includeIndividual=true, R:22)
\* is persisted with includeIndividual=false; for List/Calculation the flag does not apply and stays false.
\* Inference: saving clears the undo snapshot.
YouSaveReport ==
  /\ Authoring
  /\ savedDE' = wiDE /\ savedKind' = wiKind
  /\ savedIncl' = FALSE   \* R:21 normalization: the Library adapter persists a new Filter with includeIndividual=false
  /\ undo' = Empty
  /\ UNCHANGED <<screen, editorFrom, wiDE, wiKind, stdObj, stdEver>>

-----------------------------------------------------------------------------
\* Derived-element actions

OpenEditor(from) ==
  /\ screen' = "editor" /\ editorFrom' = from
  /\ UNCHANGED <<wi, saved, stdObj, stdEver, undo>>

\* R:19, R:46 "DE entry: report objects, dropzone, grid", only in authoring -> data retrieval. J:64.
YouNewDEFromObjectsPanel ==
  /\ screen = "authorData" /\ wiDE = "none"
  /\ OpenEditor(screen)

\* R:19, R:46 grid entry; J:14 "add derived elements ... from the grid directly".
YouNewDEFromGrid ==
  /\ screen = "authorData" /\ wiDE = "none"
  /\ OpenEditor(screen)

\* J:65-67 reading: grid DE in consumption, not saved. Enabled only when JiraGridDEInConsumption.
YouNewDEFromGridInConsumption ==
  /\ JiraGridDEInConsumption
  /\ screen = "consume" /\ wiDE = "none"
  /\ OpenEditor(screen)

\* Inference: an existing embedded DE can be reopened for edit from the same entry points (R:46 "Format/Properties").
\* Inference: a linked DE is not edited in the report editor, since its definition lives in the standalone
\* object (R:21, R:52 risk "confused with standalone-object updates"); this is an open question.
YouEditDE ==
  /\ screen = "authorData" /\ wiDE = "embedded"
  /\ OpenEditor(screen)

\* R:16 / R:22: user picks a kind and confirms. G2 (R:22): a new local Filter has includeIndividual=true (see savedIncl).
YouConfirmDE(k) ==
  /\ screen = "editor"
  /\ screen' = editorFrom /\ editorFrom' = "none"
  /\ wiDE' = "embedded"
  /\ wiKind' = k
  /\ undo' = Snapshot
  /\ UNCHANGED <<saved, stdObj, stdEver>>

\* Inference: Cancel closes the editor with no change.
YouCancelDE ==
  /\ screen = "editor"
  /\ screen' = editorFrom /\ editorFrom' = "none"
  /\ UNCHANGED <<wi, saved, stdObj, stdEver, undo>>

\* R:21 "Clear removes report bindings without deleting the standalone object"; R:46 "Clear versus individual Delete".
\* Inference: Delete is offered in authoring in both data-retrieval states.
YouDeleteOrClearDE ==
  /\ Authoring /\ wiDE /= "none"
  /\ wiDE' = "none" /\ wiKind' = NoKind
  /\ undo' = Snapshot
  /\ UNCHANGED <<screen, editorFrom, saved, stdObj, stdEver>>

\* R:21 "standalone Save As creates a reusable object and supports explicit overwrite"; R:16 Figma Save As.
\* Inference: the report keeps its embedded DE after Save As.
YouSaveDEAsStandalone ==
  /\ screen = "authorData" /\ wiDE = "embedded"
  /\ stdObj' = TRUE /\ stdEver' = TRUE
  /\ UNCHANGED <<screen, editorFrom, wi, saved, undo>>

\* R:21 "Link loads a standalone object for the matching attribute and replaces its report binding"; R:16 Link mock.
\* Inference: Public Objects may hold standalone DEs of any kind (R:9 supplies BI Web-authored ones), so the
\* linked kind is any k; stdObj tracks only that a standalone object the user can link to exists.
YouLinkStandaloneDE(k) ==
  /\ screen = "authorData" /\ stdObj /\ wiDE /= "linked"
  /\ wiDE' = "linked" /\ wiKind' = k
  /\ undo' = Snapshot
  /\ UNCHANGED <<screen, editorFrom, saved, stdObj, stdEver>>

\* Inference: authoring offers one-level Undo of the last DE change in the working instance.
YouUndo ==
  /\ Authoring /\ ~undo.none
  /\ wiDE' = undo.de /\ wiKind' = undo.kind
  /\ undo' = Empty
  /\ UNCHANGED <<screen, editorFrom, saved, stdObj, stdEver>>

Next ==
  \/ YouOpenSavedReport \/ YouReExecuteReport \/ YouEnterAuthoring
  \/ YouPauseDataRetrieval \/ YouResumeDataRetrieval \/ YouLeaveAuthoring
  \/ YouCloseReport \/ YouSaveReport
  \/ YouNewDEFromObjectsPanel \/ YouNewDEFromGrid \/ YouNewDEFromGridInConsumption
  \/ YouEditDE \/ (\E k \in Kinds : YouConfirmDE(k)) \/ YouCancelDE
  \/ YouDeleteOrClearDE \/ YouSaveDEAsStandalone \/ (\E k \in Kinds : YouLinkStandaloneDE(k)) \/ YouUndo

Spec == Init /\ [][Next]_vars

-----------------------------------------------------------------------------
\* Rules

\* INV_1: The DE editor opens only in authoring with data retrieval on. R:19 (O1), R:46, R:47 ("Out: consumption-mode creation").
INV_1 == screen = "editor" => editorFrom = "authorData"

\* INV_2: In consumption the grid shows exactly the saved definition. R:46 "consumption cases read/export saved results only"; J:67.
INV_2 == screen = "consume" => (wiDE = savedDE /\ wiKind = savedKind)

\* INV_3: A saved Filter DE is never persisted with includeIndividual=true. R:21, R:22 (G1/G2).
INV_3 == (savedDE /= "none" /\ savedKind = "Filter") => ~savedIncl

\* INV_4: A linked DE (working or saved) always refers to an existing standalone object. R:21 (Link loads a standalone object).
INV_4 == (wiDE = "linked" \/ savedDE = "linked") => stdObj

\* INV_5: Report actions (Clear, Delete, Undo, Save, Close) never delete a standalone object. R:21.
INV_5 == stdEver => stdObj

\* INV_6: A DE has a kind exactly when it exists, and the kind is List, Calculation or Filter. J:21-23, R:46.
INV_6 == /\ (wiDE = "none") <=> (wiKind = NoKind)
         /\ (savedDE = "none") <=> (savedKind = NoKind)
=============================================================================
