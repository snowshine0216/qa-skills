----------------------- MODULE ReportWorkingInstance -----------------------
(***************************************************************************)
(* Base model: one Library report working instance (Phase 1B, B2).        *)
(* Sources: ../sources.md rows S<n>; open behaviors are CONSTANTS tied to  *)
(* live probes P<n>. Feature modules EXTEND this module: they add their    *)
(* own variables and actions and wrap BaseNext with UNCHANGED on them.     *)
(*                                                                         *)
(* Definitions are versions. Every edit allocates a new version whose      *)
(* parent is the current one, so undo, save, close and execute work on     *)
(* versions and a feature never re-implements them. A feature records only *)
(* what its own edits change (kind "feature") and reads its value at any   *)
(* version through the parent chain, exactly as TVal does for the template.*)
(***************************************************************************)
EXTENDS Naturals, Sequences

CONSTANTS
  Prompted,           \* fixture shape: the report has prompts (S2)
  MaxVer,             \* model bound: definition versions in one behavior
  MaxUndo,            \* model bound: undo depth (S43 unclear)
  PauseDirties,       \* P6: does Pause alone mark the report dirty?
  SaveKeepsData,      \* S48 (guides: live grid stays) vs W1 ("after you save, data retrieval is again paused"); P15
  SaveClearsUndo,     \* S42 unclear; P11
  SaveAsClearsDirty,  \* S53: observed FALSE, labelled a defect in the guide
  CarriedIsUnsaved,   \* unclear: is state carried by "Edit with current selections" an unsaved change?
  UndoReExecutes,     \* S43; P12: with data on, does Undo/Redo re-run the report?
  RepromptKeepsEdits, \* S63; P18: does an editor re-prompt keep unsaved template edits?
  ExtInit             \* initial values of the feature extension record (base-only: NoExt)

NoVer == 0
Vers  == 1..MaxVer
Objs  == {"orig", "copy"}
Kinds == {"none", "saved", "template", "filter", "carried", "feature"}
Min(a, b) == IF a < b THEN a ELSE b

VARIABLES
  screen,      \* "closed" | "prompt" | "consume" | "author" | "confirm" (S1, S2, S9, S19)
  promptFrom,  \* why the prompt dialog is open: "none" | "open" | "consume" | "resume" | "reprompt" (S2, S26, S58)
  retrieval,   \* editor data retrieval: "paused" | "on" (S23); consumption always shows data (S25)
  obj,         \* object the instance is bound to; Save As rebinds it to the copy (S49)
  savedOf,     \* saved definition version of each object (NoVer = object does not exist)
  wVer,        \* working definition version of the instance
  xVer,        \* version whose results the instance last executed (NoVer = never executed)
  dirty,       \* the editor will ask "Do you want to save your report?" on Close (S19, S20, S47)
  undoS, redoS,\* editor undo/redo history of versions (S38, S39)
  nextVer,     \* last allocated version
  parent,      \* parent version of each version
  kind,        \* what made each version
  entry,       \* how the editor was entered: "none" | "plain" | "selections" | "url" (S10, S11, S7)
  entryVer,    \* consumption version before "Edit with current selections" (S21)
  entryManip,  \* consumption had view changes before "Edit with current selections" (S21)
  startVer,    \* version when the editor session started
  vManip,      \* consumption view filter / sort / page-by changes on the instance (S13, S70)
  silentLoss,  \* ghost: the editor was left without asking while edits were unsaved
  ext          \* feature extension: a record with at least field "modal" (a feature dialog is open).
               \* Base actions require ~ext.modal and leave ext unchanged; features own the rest.

baseVars == <<screen, promptFrom, retrieval, obj, savedOf, wVer, xVer, dirty, undoS, redoS,
              nextVer, parent, kind, entry, entryVer, entryManip, startVer, vManip, silentLoss>>
allVars  == <<baseVars, ext>>

\* Base-only extension. A feature module defines its own set and binds it in its cfg: ExtInit <- FeatureExtInit.
NoExt == {[modal |-> FALSE]}
Frame == ~ext.modal /\ UNCHANGED ext

RECURSIVE TVal(_)
\* Template-and-filter content at version v: the latest version on v's chain that changed it.
TVal(v) == IF kind[v] \in {"saved", "template", "filter", "carried"} THEN v ELSE TVal(parent[v])

Saved          == savedOf[obj]
UnsavedDef     == wVer # Saved
UnsavedTemplate == TVal(wVer) # TVal(Saved)
Live           == screen = "author" /\ retrieval = "on"
\* The BCFR-6858 family state, exported for feature modules.
ExecutedUnsavedTemplate == Live /\ xVer = wVer /\ UnsavedTemplate

TypeOK ==
  /\ screen \in {"closed", "prompt", "consume", "author", "confirm"}
  /\ promptFrom \in {"none", "open", "consume", "resume", "reprompt"}
  /\ retrieval \in {"paused", "on"}
  /\ obj \in Objs /\ savedOf \in [Objs -> Vers \cup {NoVer}] /\ savedOf["orig"] # NoVer
  /\ wVer \in Vers /\ xVer \in Vers \cup {NoVer} /\ startVer \in Vers \cup {NoVer}
  /\ entryVer \in Vers \cup {NoVer}
  /\ dirty \in BOOLEAN /\ vManip \in BOOLEAN /\ entryManip \in BOOLEAN /\ silentLoss \in BOOLEAN
  /\ Len(undoS) <= MaxUndo /\ Len(redoS) <= MaxUndo
  /\ nextVer \in Vers /\ kind \in [Vers -> Kinds] /\ parent \in [Vers -> Vers \cup {NoVer}]
  /\ entry \in {"none", "plain", "selections", "url"}

\* Start: the report exists, saved as version 1; nothing is open.
Init ==
  /\ screen = "closed" /\ promptFrom = "none" /\ retrieval = "paused"
  /\ obj = "orig" /\ savedOf = [o \in Objs |-> IF o = "orig" THEN 1 ELSE NoVer]
  /\ wVer = 1 /\ xVer = NoVer /\ dirty = FALSE /\ undoS = <<>> /\ redoS = <<>>
  /\ nextVer = 1 /\ parent = [v \in Vers |-> NoVer]
  /\ kind = [v \in Vers |-> IF v = 1 THEN "saved" ELSE "none"]
  /\ entry = "none" /\ entryVer = NoVer /\ entryManip = FALSE /\ startVer = NoVer
  /\ vManip = FALSE /\ silentLoss = FALSE
  /\ ext \in ExtInit

NewVer == nextVer + 1
Alloc(k) ==
  /\ nextVer < MaxVer
  /\ nextVer' = NewVer
  /\ parent' = [parent EXCEPT ![NewVer] = wVer]
  /\ kind' = [kind EXCEPT ![NewVer] = k]
  /\ wVer' = NewVer
Push(s, v) == SubSeq(<<v>> \o s, 1, Min(MaxUndo, Len(s) + 1))
NoHistory == undoS' = <<>> /\ redoS' = <<>>

-----------------------------------------------------------------------------
\* Opening and consumption

\* S1, S2, S3: a fresh open creates a new instance from the saved definition and executes it,
\* after the prompt page for a prompted report.
YouOpenReport ==
  /\ screen = "closed"
  /\ \E o \in Objs :
       /\ savedOf[o] # NoVer
       /\ obj' = o /\ wVer' = savedOf[o]
       /\ IF Prompted
            THEN screen' = "prompt" /\ promptFrom' = "open" /\ xVer' = NoVer
            ELSE screen' = "consume" /\ promptFrom' = "none" /\ xVer' = savedOf[o]
  /\ retrieval' = "on" /\ dirty' = FALSE /\ NoHistory /\ vManip' = FALSE
  /\ entry' = "none" /\ entryVer' = NoVer /\ entryManip' = FALSE /\ startVer' = NoVer
  /\ UNCHANGED <<savedOf, nextVer, parent, kind, silentLoss>>
  /\ Frame

\* S7: the /edit URL opens a new paused editor instance on the saved definition.
YouOpenEditorByUrl ==
  /\ screen = "closed"
  /\ \E o \in Objs : savedOf[o] # NoVer /\ obj' = o /\ wVer' = savedOf[o] /\ startVer' = savedOf[o]
  /\ screen' = "author" /\ retrieval' = "paused" /\ xVer' = NoVer /\ dirty' = FALSE /\ NoHistory
  /\ entry' = "url" /\ entryVer' = NoVer /\ entryManip' = FALSE /\ vManip' = FALSE
  /\ UNCHANGED <<promptFrom, savedOf, nextVer, parent, kind, silentLoss>>
  /\ Frame

\* S2, S61: answering executes. S63/P18: an editor re-prompt may reload the saved template.
YouAnswerPrompts ==
  /\ screen = "prompt"
  /\ screen' = IF promptFrom \in {"open", "consume"} THEN "consume" ELSE "author"
  /\ retrieval' = "on" /\ promptFrom' = "none"
  /\ IF promptFrom = "reprompt" /\ ~RepromptKeepsEdits
       THEN wVer' = Saved /\ xVer' = Saved /\ NoHistory
       ELSE xVer' = wVer /\ UNCHANGED <<wVer, undoS, redoS>>
  /\ UNCHANGED <<obj, savedOf, dirty, nextVer, parent, kind, entry, entryVer, entryManip, startVer, vManip, silentLoss>>
  /\ Frame

\* S60. Inference: cancelling the first prompt of an open returns to Library.
YouCancelPrompts ==
  /\ screen = "prompt"
  /\ screen' = CASE promptFrom = "open" -> "closed"
                 [] promptFrom = "consume" -> "consume"
                 [] OTHER -> "author"
  /\ promptFrom' = "none"
  /\ UNCHANGED <<retrieval, obj, savedOf, wVer, xVer, dirty, undoS, redoS, nextVer, parent, kind,
                 entry, entryVer, entryManip, startVer, vManip, silentLoss>>
  /\ Frame

\* S13, S70: view filter, sort or page-by in consumption change the instance, not the definition.
YouChangeTheViewInConsumption ==
  /\ screen = "consume" /\ ~vManip
  /\ vManip' = TRUE
  /\ UNCHANGED <<screen, promptFrom, retrieval, obj, savedOf, wVer, xVer, dirty, undoS, redoS,
                 nextVer, parent, kind, entry, entryVer, entryManip, startVer, silentLoss>>
  /\ Frame

\* W2, S64: Reset returns to the original report; on a prompted report it re-prompts.
YouResetConsumption ==
  /\ screen = "consume" /\ vManip
  /\ vManip' = FALSE
  /\ IF Prompted THEN screen' = "prompt" /\ promptFrom' = "consume" ELSE UNCHANGED <<screen, promptFrom>>
  /\ UNCHANGED <<retrieval, obj, savedOf, wVer, xVer, dirty, undoS, redoS, nextVer, parent, kind,
                 entry, entryVer, entryManip, startVer, silentLoss>>
  /\ Frame

\* S58: consumption re-prompt.
YouRepromptInConsumption ==
  /\ screen = "consume" /\ Prompted
  /\ screen' = "prompt" /\ promptFrom' = "consume"
  /\ UNCHANGED <<retrieval, obj, savedOf, wVer, xVer, dirty, undoS, redoS, nextVer, parent, kind,
                 entry, entryVer, entryManip, startVer, vManip, silentLoss>>
  /\ Frame

\* Inference: leaving consumption asks nothing (S44: consumption has no Save).
YouLeaveConsumption ==
  /\ screen = "consume"
  /\ screen' = "closed" /\ wVer' = Saved /\ xVer' = NoVer /\ vManip' = FALSE /\ retrieval' = "paused"
  /\ UNCHANGED <<promptFrom, obj, savedOf, dirty, undoS, redoS, nextVer, parent, kind,
                 entry, entryVer, entryManip, startVer, silentLoss>>
  /\ Frame

-----------------------------------------------------------------------------
\* Entering and working in the editor

\* S10: ordinary Edit: new paused instance on the saved definition; consumption state is dropped.
YouClickEdit ==
  /\ screen = "consume"
  /\ screen' = "author" /\ retrieval' = "paused" /\ wVer' = Saved /\ xVer' = NoVer /\ startVer' = Saved
  /\ dirty' = FALSE /\ NoHistory /\ vManip' = FALSE
  /\ entry' = "plain" /\ entryVer' = NoVer /\ entryManip' = FALSE
  /\ UNCHANGED <<promptFrom, obj, savedOf, nextVer, parent, kind, silentLoss>>
  /\ Frame

\* S11, S13, S15: same live instance, consumption changes carried, undo history empty.
YouEditWithCurrentSelections ==
  /\ screen = "consume"
  /\ screen' = "author" /\ retrieval' = "on"
  /\ entry' = "selections" /\ entryVer' = wVer /\ entryManip' = vManip /\ vManip' = FALSE /\ NoHistory
  /\ IF vManip
       THEN Alloc("carried") /\ xVer' = NewVer /\ startVer' = NewVer /\ dirty' = CarriedIsUnsaved
       ELSE startVer' = wVer /\ UNCHANGED <<wVer, xVer, nextVer, parent, kind, dirty>>
  /\ UNCHANGED <<promptFrom, obj, savedOf, silentLoss>>
  /\ Frame

\* S26, S27, S39, S20: Resume executes (prompting first if the instance never ran a prompted
\* report), clears undo history, and marks the report dirty by itself.
YouResumeDataRetrieval ==
  /\ screen = "author" /\ retrieval = "paused"
  /\ NoHistory /\ dirty' = TRUE
  /\ IF Prompted /\ xVer = NoVer
       THEN screen' = "prompt" /\ promptFrom' = "resume" /\ UNCHANGED <<retrieval, xVer>>
       ELSE retrieval' = "on" /\ xVer' = wVer /\ UNCHANGED <<screen, promptFrom>>
  /\ UNCHANGED <<obj, savedOf, wVer, nextVer, parent, kind, entry, entryVer, entryManip, startVer, vManip, silentLoss>>
  /\ Frame

\* S23, S28, S39: Pause clears undo history; P6 decides whether it dirties.
YouPauseDataRetrieval ==
  /\ Live
  /\ retrieval' = "paused" /\ NoHistory /\ dirty' = (dirty \/ PauseDirties)
  /\ UNCHANGED <<screen, promptFrom, obj, savedOf, wVer, xVer, nextVer, parent, kind,
                 entry, entryVer, entryManip, startVer, vManip, silentLoss>>
  /\ Frame

\* S32, S33, S38: a template edit is undoable; with data on it runs at once (implied, P7).
YouEditTheTemplate ==
  /\ screen = "author" /\ Alloc("template")
  /\ undoS' = Push(undoS, wVer) /\ redoS' = <<>> /\ dirty' = TRUE
  /\ xVer' = IF retrieval = "on" THEN NewVer ELSE xVer
  /\ UNCHANGED <<screen, promptFrom, retrieval, obj, savedOf, entry, entryVer, entryManip, startVer, vManip, silentLoss>>
  /\ Frame

\* S34, S39: a report or view filter edit (with Apply when live) runs and clears undo history.
YouEditAFilter ==
  /\ screen = "author" /\ Alloc("filter")
  /\ NoHistory /\ dirty' = TRUE
  /\ xVer' = IF retrieval = "on" THEN NewVer ELSE xVer
  /\ UNCHANGED <<screen, promptFrom, retrieval, obj, savedOf, entry, entryVer, entryManip, startVer, vManip, silentLoss>>
  /\ Frame

\* S38, S43/P12.
YouUndo ==
  /\ screen = "author" /\ undoS # <<>>
  /\ wVer' = Head(undoS) /\ undoS' = Tail(undoS) /\ redoS' = Push(redoS, wVer) /\ dirty' = TRUE
  /\ xVer' = IF retrieval = "on" /\ UndoReExecutes THEN Head(undoS) ELSE xVer
  /\ UNCHANGED <<screen, promptFrom, retrieval, obj, savedOf, nextVer, parent, kind,
                 entry, entryVer, entryManip, startVer, vManip, silentLoss>>
  /\ Frame

YouRedo ==
  /\ screen = "author" /\ redoS # <<>>
  /\ wVer' = Head(redoS) /\ redoS' = Tail(redoS) /\ undoS' = Push(undoS, wVer) /\ dirty' = TRUE
  /\ xVer' = IF retrieval = "on" /\ UndoReExecutes THEN Head(redoS) ELSE xVer
  /\ UNCHANGED <<screen, promptFrom, retrieval, obj, savedOf, nextVer, parent, kind,
                 entry, entryVer, entryManip, startVer, vManip, silentLoss>>
  /\ Frame

\* S35: editor Re-Execute runs the current definition. Paused behavior is P9 (not modelled yet).
YouReExecuteInTheEditor ==
  /\ Live /\ xVer # wVer
  /\ xVer' = wVer
  /\ UNCHANGED <<screen, promptFrom, retrieval, obj, savedOf, wVer, dirty, undoS, redoS, nextVer, parent, kind,
                 entry, entryVer, entryManip, startVer, vManip, silentLoss>>
  /\ Frame

\* S58.
YouRepromptInTheEditor ==
  /\ Live /\ Prompted
  /\ screen' = "prompt" /\ promptFrom' = "reprompt"
  /\ UNCHANGED <<retrieval, obj, savedOf, wVer, xVer, dirty, undoS, redoS, nextVer, parent, kind,
                 entry, entryVer, entryManip, startVer, vManip, silentLoss>>
  /\ Frame

\* S46, S47, S48 / P15, S42 / P11.
YouSave ==
  /\ screen = "author"
  /\ savedOf' = [savedOf EXCEPT ![obj] = wVer] /\ dirty' = FALSE
  /\ retrieval' = IF SaveKeepsData THEN retrieval ELSE "paused"
  /\ IF SaveClearsUndo THEN NoHistory ELSE UNCHANGED <<undoS, redoS>>
  /\ UNCHANGED <<screen, promptFrom, obj, wVer, xVer, nextVer, parent, kind,
                 entry, entryVer, entryManip, startVer, vManip, silentLoss>>
  /\ Frame

\* S49, S52, S53: Save As writes the copy and rebinds the editor to it in place.
YouSaveAs ==
  /\ screen = "author"
  /\ obj' = "copy" /\ savedOf' = [savedOf EXCEPT !["copy"] = wVer]
  /\ dirty' = IF SaveAsClearsDirty THEN FALSE ELSE dirty
  /\ UNCHANGED <<screen, promptFrom, retrieval, wVer, xVer, undoS, redoS, nextVer, parent, kind,
                 entry, entryVer, entryManip, startVer, vManip, silentLoss>>
  /\ Frame

-----------------------------------------------------------------------------
\* Leaving the editor

\* S18, S21 (P3): after "Edit with current selections" the editor returns to the pre-edit
\* consumption instance; otherwise it goes to Library.
Leave(lost) ==
  /\ IF entry = "selections"
       THEN screen' = "consume" /\ wVer' = entryVer /\ xVer' = entryVer /\ retrieval' = "on" /\ vManip' = entryManip
       ELSE screen' = "closed" /\ wVer' = savedOf'[obj] /\ xVer' = NoVer /\ retrieval' = "paused" /\ vManip' = FALSE
  /\ NoHistory /\ dirty' = FALSE
  /\ entry' = "none" /\ entryVer' = NoVer /\ entryManip' = FALSE /\ startVer' = NoVer
  /\ silentLoss' = (silentLoss \/ lost)
  /\ UNCHANGED <<promptFrom, obj, nextVer, parent, kind>>

\* S18, S19: File > Close asks only when dirty.
YouCloseTheEditor ==
  /\ screen = "author"
  /\ IF dirty
       THEN screen' = "confirm"
            /\ UNCHANGED <<promptFrom, retrieval, obj, savedOf, wVer, xVer, dirty, undoS, redoS, nextVer, parent, kind,
                           entry, entryVer, entryManip, startVer, vManip, silentLoss>>
       ELSE UNCHANGED savedOf /\ Leave(wVer \notin {startVer, Saved})
  /\ Frame

\* S19, S21.
YouChooseDontSave == screen = "confirm" /\ UNCHANGED savedOf /\ Leave(FALSE) /\ Frame
YouChooseSave     == screen = "confirm" /\ savedOf' = [savedOf EXCEPT ![obj] = wVer] /\ Leave(FALSE) /\ Frame

\* S22 (P4, Inference): Cancel keeps the editor as it was.
YouChooseCancel ==
  /\ screen = "confirm" /\ screen' = "author"
  /\ UNCHANGED <<promptFrom, retrieval, obj, savedOf, wVer, xVer, dirty, undoS, redoS, nextVer, parent, kind,
                 entry, entryVer, entryManip, startVer, vManip, silentLoss>>
  /\ Frame

\* S65, S66 (P19): after a timeout and a new login the editor is paused on the saved definition;
\* unsaved edits are gone without a warning. Not a user "leave", so silentLoss is unchanged.
YourSessionTimesOut ==
  /\ screen = "author"
  /\ wVer' = Saved /\ startVer' = Saved /\ xVer' = NoVer /\ retrieval' = "paused" /\ dirty' = FALSE /\ NoHistory
  /\ entry' = "url" /\ entryVer' = NoVer /\ entryManip' = FALSE
  /\ UNCHANGED <<screen, promptFrom, obj, savedOf, nextVer, parent, kind, vManip, silentLoss>>
  /\ Frame

BaseNext ==
  \/ YouOpenReport
  \/ YouOpenEditorByUrl
  \/ YouAnswerPrompts
  \/ YouCancelPrompts
  \/ YouChangeTheViewInConsumption
  \/ YouResetConsumption
  \/ YouRepromptInConsumption
  \/ YouLeaveConsumption
  \/ YouClickEdit
  \/ YouEditWithCurrentSelections
  \/ YouResumeDataRetrieval
  \/ YouPauseDataRetrieval
  \/ YouEditTheTemplate
  \/ YouEditAFilter
  \/ YouUndo
  \/ YouRedo
  \/ YouReExecuteInTheEditor
  \/ YouRepromptInTheEditor
  \/ YouSave
  \/ YouSaveAs
  \/ YouCloseTheEditor
  \/ YouChooseDontSave
  \/ YouChooseCancel
  \/ YourSessionTimesOut
  \/ YouChooseSave

\* Feature modules define their own Next and Spec; the base runs through BaseSpec.
BaseSpec == Init /\ [][BaseNext]_allVars

-----------------------------------------------------------------------------
\* Rules the reader agrees to (base invariants; feature modules add their own)

\* INV_LIVE: in a live editor the grid shows the current definition.
INV_LIVE == Live => xVer = wVer
\* INV_NOLOSS: leaving the editor never drops your edits without asking.
INV_NOLOSS == ~silentLoss
\* INV_ASK: "Do you want to save your report?" appears only when something would be lost.
INV_ASK == screen = "confirm" => UnsavedDef
\* INV_CONSUME: consumption shows the saved template and filters.
INV_CONSUME == screen = "consume" => TVal(wVer) = TVal(Saved)

\* Chart-only VIEW (ReportWorkingInstanceChart.cfg): TLC merges states the reader cannot tell apart.
\* Never used for checking; the checking configs have no VIEW.
ChartView == <<screen, promptFrom, retrieval, UnsavedTemplate, xVer = wVer, dirty, vManip, entry>>
=============================================================================
