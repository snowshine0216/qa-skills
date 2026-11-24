----------------------- MODULE ReportWorkingInstance -----------------------
(***************************************************************************)
(* Base model: one Library report working instance (Phase 1B, B2).        *)
(* Sources: ../sources.md rows S<n> and live probes P<n> (../probes.md,    *)
(* tec-l-1183620, 2026-11-24). Behaviors no probe settled stay CONSTANTS.  *)
(*                                                                         *)
(* Definitions are versions. Every edit allocates a new version whose      *)
(* parent is the current one, so undo, save, close and execute work on     *)
(* versions. A feature module EXTENDS this module, keeps its own state in  *)
(* the record "ext", and makes its edits through FeatureEdit; it never     *)
(* re-implements template, execute, undo, save or close. It reads its own  *)
(* value at any version through the parent chain, as TVal does here.       *)
(***************************************************************************)
EXTENDS Naturals, Sequences

CONSTANTS
  Prompted,          \* fixture shape: the report has prompts (S2)
  MaxVer,            \* model bound: definition versions in one behavior
  MaxUndo,           \* model bound: undo depth (the product's limit is 20, P12)
  CarriedIsUnsaved,  \* open: do consumption sort/page-by changes carried by Edit (P2) count as unsaved?
  AddClearsUndo,     \* open: adds never arm Undo (P10); does an add also clear an armed history?
  ExtInit            \* initial values of the feature record; base-only cfg binds NoExt

NoVer == 0
Vers  == 1..MaxVer
Objs  == {"orig", "copy"}
Kinds == {"none", "saved", "template", "filter", "carried", "feature"}
Min(a, b) == IF a < b THEN a ELSE b

VARIABLES
  screen,      \* "closed" | "prompt" | "consume" | "author" | "confirm" (S1, S2, S19)
  promptFrom,  \* why the prompt dialog is open: "none" | "open" | "consume" | "resume" | "reprompt"
  retrieval,   \* editor data retrieval "paused" | "on" (S23); consumption always shows data (S25)
  obj,         \* object the instance is bound to; Save As rebinds it to the copy (S49)
  savedOf,     \* saved definition version per object (NoVer = object does not exist)
  wVer,        \* working definition version
  xVer,        \* version whose results the grid shows (NoVer = no results)
  dirty,       \* Close or Home will ask "Do you want to save your report?" (S19)
  undoS, redoS,\* editor undo/redo history of versions
  nextVer,     \* last allocated version
  parent,      \* parent version of each version
  kind,        \* what made each version
  entry,       \* how the editor was entered: "none" | "edit" (Edit button, P2) | "url" (direct /edit, P1)
  startVer,    \* version when the editor session started
  vManip,      \* consumption sort / page-by / view filter changes on the instance (S13, S70)
  silentLoss,  \* ghost: the editor was left without asking while edits were unsaved
  ext          \* feature record with at least field "modal"; base actions wait while ext.modal

sessionVars == <<screen, promptFrom, retrieval, obj, savedOf, entry, startVer, vManip, silentLoss>>
defVars     == <<wVer, xVer, dirty, undoS, redoS, nextVer, parent, kind>>
baseVars    == <<sessionVars, defVars>>
allVars     == <<baseVars, ext>>

NoExt == {[modal |-> FALSE]}
Frame == ~ext.modal /\ UNCHANGED ext

RECURSIVE TVal(_)
\* Template-and-filter content at version v: the latest version on v's chain that changed it.
TVal(v) == IF kind[v] \in {"saved", "template", "filter", "carried"} THEN v ELSE TVal(parent[v])

Saved           == savedOf[obj]
Live            == screen = "author" /\ retrieval = "on"
UnsavedDef      == wVer # Saved
UnsavedTemplate == TVal(wVer) # TVal(Saved)
\* The BCFR-6858 family state, exported for feature modules.
ExecutedUnsavedTemplate == Live /\ xVer = wVer /\ UnsavedTemplate

TypeOK ==
  /\ screen \in {"closed", "prompt", "consume", "author", "confirm"}
  /\ promptFrom \in {"none", "open", "consume", "resume", "reprompt"}
  /\ retrieval \in {"paused", "on"}
  /\ obj \in Objs /\ savedOf \in [Objs -> Vers \cup {NoVer}] /\ savedOf["orig"] # NoVer
  /\ wVer \in Vers /\ xVer \in Vers \cup {NoVer} /\ startVer \in Vers \cup {NoVer}
  /\ dirty \in BOOLEAN /\ vManip \in BOOLEAN /\ silentLoss \in BOOLEAN
  /\ Len(undoS) <= MaxUndo /\ Len(redoS) <= MaxUndo
  /\ nextVer \in Vers /\ kind \in [Vers -> Kinds] /\ parent \in [Vers -> Vers \cup {NoVer}]
  /\ entry \in {"none", "edit", "url"}

\* Start: the report exists, saved as version 1; nothing is open.
Init ==
  /\ screen = "closed" /\ promptFrom = "none" /\ retrieval = "paused"
  /\ obj = "orig" /\ savedOf = [o \in Objs |-> IF o = "orig" THEN 1 ELSE NoVer]
  /\ wVer = 1 /\ xVer = NoVer /\ dirty = FALSE /\ undoS = <<>> /\ redoS = <<>>
  /\ nextVer = 1 /\ parent = [v \in Vers |-> NoVer]
  /\ kind = [v \in Vers |-> IF v = 1 THEN "saved" ELSE "none"]
  /\ entry = "none" /\ startVer = NoVer /\ vManip = FALSE /\ silentLoss = FALSE
  /\ ext \in ExtInit

NewVer == nextVer + 1
Alloc(k) ==
  /\ nextVer < MaxVer
  /\ nextVer' = NewVer
  /\ parent' = [parent EXCEPT ![NewVer] = wVer]
  /\ kind' = [kind EXCEPT ![NewVer] = k]
  /\ wVer' = NewVer
Push(s, v) == SubSeq(<<v>> \o s, 1, Min(MaxUndo, Len(s) + 1))
NoHistory  == undoS' = <<>> /\ redoS' = <<>>
\* With data on, a definition edit runs at once (P7); paused, results stay as they were.
RunIfLive  == xVer' = IF retrieval = "on" THEN NewVer ELSE xVer

\* For feature modules: an undoable definition edit made by a feature action (like a chip removal, P10).
\* The feature sets ext' itself, typically ext.<field>[NewVer].
FeatureEdit ==
  /\ screen = "author" /\ Alloc("feature")
  /\ undoS' = Push(undoS, wVer) /\ redoS' = <<>> /\ dirty' = TRUE /\ RunIfLive
  /\ UNCHANGED sessionVars
\* For feature modules: a feature dialog opens or closes and nothing else changes.
FeatureOverlay == UNCHANGED baseVars

-----------------------------------------------------------------------------
\* Opening and consumption

\* S1, S2, S3: a fresh open creates an instance from the saved definition and runs it, after the
\* prompt page for a prompted report.
YouOpenReport ==
  /\ screen = "closed"
  /\ \E o \in Objs :
       /\ savedOf[o] # NoVer
       /\ obj' = o /\ wVer' = savedOf[o]
       /\ IF Prompted
            THEN screen' = "prompt" /\ promptFrom' = "open" /\ xVer' = NoVer
            ELSE screen' = "consume" /\ promptFrom' = "none" /\ xVer' = savedOf[o]
  /\ retrieval' = "on" /\ dirty' = FALSE /\ NoHistory /\ vManip' = FALSE
  /\ entry' = "none" /\ startVer' = NoVer
  /\ UNCHANGED <<savedOf, nextVer, parent, kind, silentLoss>>
  /\ Frame

\* P1, S7: a direct /edit URL opens a new paused instance on the saved definition.
YouOpenTheEditorUrl ==
  /\ screen = "closed"
  /\ \E o \in Objs : savedOf[o] # NoVer /\ obj' = o /\ wVer' = savedOf[o] /\ startVer' = savedOf[o]
  /\ screen' = "author" /\ retrieval' = "paused" /\ xVer' = NoVer /\ dirty' = FALSE /\ NoHistory
  /\ entry' = "url" /\ vManip' = FALSE
  /\ UNCHANGED <<promptFrom, savedOf, nextVer, parent, kind, silentLoss>>
  /\ Frame

\* S2, S61: Apply runs the report. P18: an editor re-prompt keeps unsaved template edits and clears Undo.
YouAnswerThePrompts ==
  /\ screen = "prompt"
  /\ screen' = IF promptFrom \in {"open", "consume"} THEN "consume" ELSE "author"
  /\ retrieval' = "on" /\ promptFrom' = "none" /\ xVer' = wVer
  /\ IF promptFrom = "reprompt" THEN NoHistory ELSE UNCHANGED <<undoS, redoS>>
  /\ UNCHANGED <<obj, savedOf, wVer, dirty, nextVer, parent, kind, entry, startVer, vManip, silentLoss>>
  /\ Frame

\* S60, P11: Cancel keeps everything. Cancel on the first prompt of an open returns to Library
\* (observed in the D6 M1 run: it left the report URL).
YouCancelThePrompts ==
  /\ screen = "prompt"
  /\ screen' = CASE promptFrom = "open" -> "closed" [] promptFrom = "consume" -> "consume" [] OTHER -> "author"
  /\ promptFrom' = "none"
  /\ UNCHANGED <<retrieval, obj, savedOf, entry, startVer, vManip, silentLoss>> /\ UNCHANGED defVars
  /\ Frame

\* S13, S70, P2: sort, page-by or view filter in consumption change the instance, not the definition.
YouChangeTheViewInConsumption ==
  /\ screen = "consume" /\ ~vManip
  /\ vManip' = TRUE
  /\ UNCHANGED <<screen, promptFrom, retrieval, obj, savedOf, entry, startVer, silentLoss>> /\ UNCHANGED defVars
  /\ Frame

\* W2, S64: Reset returns to the original report; on a prompted report it re-prompts.
YouResetTheReport ==
  /\ screen = "consume" /\ vManip
  /\ vManip' = FALSE
  /\ IF Prompted THEN screen' = "prompt" /\ promptFrom' = "consume" ELSE UNCHANGED <<screen, promptFrom>>
  /\ UNCHANGED <<retrieval, obj, savedOf, entry, startVer, silentLoss>> /\ UNCHANGED defVars
  /\ Frame

\* S58: consumption re-prompt.
YouRepromptInConsumption ==
  /\ screen = "consume" /\ Prompted
  /\ screen' = "prompt" /\ promptFrom' = "consume"
  /\ UNCHANGED <<retrieval, obj, savedOf, entry, startVer, vManip, silentLoss>> /\ UNCHANGED defVars
  /\ Frame

\* S44: consumption has no Save, so leaving it asks nothing.
YouLeaveConsumption ==
  /\ screen = "consume"
  /\ screen' = "closed" /\ wVer' = Saved /\ xVer' = NoVer /\ vManip' = FALSE /\ retrieval' = "paused"
  /\ UNCHANGED <<promptFrom, obj, savedOf, dirty, undoS, redoS, nextVer, parent, kind, entry, startVer, silentLoss>>
  /\ Frame

-----------------------------------------------------------------------------
\* Entering and working in the editor

\* P2: Edit keeps the live consumption instance (renderMode), data on, sort and page-by carried.
YouClickEdit ==
  /\ screen = "consume"
  /\ screen' = "author" /\ retrieval' = "on" /\ entry' = "edit" /\ vManip' = FALSE /\ NoHistory
  /\ IF vManip
       THEN Alloc("carried") /\ xVer' = NewVer /\ startVer' = NewVer /\ dirty' = CarriedIsUnsaved
       ELSE startVer' = wVer /\ UNCHANGED <<wVer, xVer, nextVer, parent, kind, dirty>>
  /\ UNCHANGED <<promptFrom, obj, savedOf, silentLoss>>
  /\ Frame

\* S26, S27, S39, P6: Resume runs the report (prompting first on a never-run prompted instance),
\* clears Undo, and marks the report dirty by itself.
YouResumeDataRetrieval ==
  /\ screen = "author" /\ retrieval = "paused"
  /\ NoHistory /\ dirty' = TRUE
  /\ IF Prompted /\ xVer = NoVer
       THEN screen' = "prompt" /\ promptFrom' = "resume" /\ UNCHANGED <<retrieval, xVer>>
       ELSE retrieval' = "on" /\ xVer' = wVer /\ UNCHANGED <<screen, promptFrom>>
  /\ UNCHANGED <<obj, savedOf, wVer, nextVer, parent, kind, entry, startVer, vManip, silentLoss>>
  /\ Frame

\* P6, S39: Pause is offered only with data on; it clears the grid and Undo and does not clear dirty.
YouPauseDataRetrieval ==
  /\ Live
  /\ retrieval' = "paused" /\ xVer' = NoVer /\ NoHistory
  /\ UNCHANGED <<screen, promptFrom, obj, savedOf, wVer, dirty, nextVer, parent, kind, entry, startVer, vManip, silentLoss>>
  /\ Frame

\* P10: adding an object (context menu or drag) never arms Undo; P7: with data on it runs at once.
YouAddToTheTemplate ==
  /\ screen = "author" /\ Alloc("template")
  /\ IF AddClearsUndo THEN NoHistory ELSE UNCHANGED <<undoS, redoS>>
  /\ dirty' = TRUE /\ RunIfLive
  /\ UNCHANGED sessionVars
  /\ Frame

\* P10, P12: removing a chip or pivoting arms Undo; P7: with data on it runs at once.
YouRemoveOrMoveATemplateObject ==
  /\ screen = "author" /\ Alloc("template")
  /\ undoS' = Push(undoS, wVer) /\ redoS' = <<>> /\ dirty' = TRUE /\ RunIfLive
  /\ UNCHANGED sessionVars
  /\ Frame

\* S34, S39: a report or view filter edit (Apply when live) runs and clears Undo.
YouEditAFilter ==
  /\ screen = "author" /\ Alloc("filter")
  /\ NoHistory /\ dirty' = TRUE /\ RunIfLive
  /\ UNCHANGED sessionVars
  /\ Frame

\* P12: Undo and Redo replay the change and refresh the grid.
YouUndo ==
  /\ screen = "author" /\ undoS # <<>>
  /\ wVer' = Head(undoS) /\ undoS' = Tail(undoS) /\ redoS' = Push(redoS, wVer) /\ dirty' = TRUE
  /\ xVer' = IF retrieval = "on" THEN Head(undoS) ELSE xVer
  /\ UNCHANGED <<nextVer, parent, kind>> /\ UNCHANGED sessionVars
  /\ Frame

YouRedo ==
  /\ screen = "author" /\ redoS # <<>>
  /\ wVer' = Head(redoS) /\ redoS' = Tail(redoS) /\ undoS' = Push(undoS, wVer) /\ dirty' = TRUE
  /\ xVer' = IF retrieval = "on" THEN Head(redoS) ELSE xVer
  /\ UNCHANGED <<nextVer, parent, kind>> /\ UNCHANGED sessionVars
  /\ Frame

\* P9: Re-Execute is disabled while paused; with data on it runs and clears Undo.
YouReExecuteInTheEditor ==
  /\ Live
  /\ xVer' = wVer /\ NoHistory
  /\ UNCHANGED <<wVer, dirty, nextVer, parent, kind>> /\ UNCHANGED sessionVars
  /\ Frame

\* S58.
YouRepromptInTheEditor ==
  /\ Live /\ Prompted
  /\ screen' = "prompt" /\ promptFrom' = "reprompt"
  /\ UNCHANGED <<retrieval, obj, savedOf, entry, startVer, vManip, silentLoss>> /\ UNCHANGED defVars
  /\ Frame

\* P15, S46, S47: in-place Save keeps data on and the instance, clears dirty and Undo.
YouSave ==
  /\ screen = "author"
  /\ savedOf' = [savedOf EXCEPT ![obj] = wVer] /\ dirty' = FALSE /\ NoHistory
  /\ UNCHANGED <<screen, promptFrom, retrieval, obj, entry, startVer, vManip, silentLoss>>
  /\ UNCHANGED <<wVer, xVer, nextVer, parent, kind>>
  /\ Frame

\* S49, P11: Save As writes the copy, rebinds the editor to it, clears dirty and keeps Undo.
YouSaveAs ==
  /\ screen = "author"
  /\ obj' = "copy" /\ savedOf' = [savedOf EXCEPT !["copy"] = wVer] /\ dirty' = FALSE
  /\ UNCHANGED <<screen, promptFrom, retrieval, entry, startVer, vManip, silentLoss>>
  /\ UNCHANGED <<wVer, xVer, undoS, redoS, nextVer, parent, kind>>
  /\ Frame

-----------------------------------------------------------------------------
\* Leaving the editor

\* P3: leaving returns to where you entered. From Edit: consumption on a new instance of the saved
\* definition. From the URL: Library. Reopening shows the saved definition.
Leave(lost) ==
  /\ IF entry = "edit"
       THEN screen' = "consume" /\ wVer' = savedOf'[obj] /\ xVer' = savedOf'[obj] /\ retrieval' = "on"
       ELSE screen' = "closed" /\ wVer' = savedOf'[obj] /\ xVer' = NoVer /\ retrieval' = "paused"
  /\ NoHistory /\ dirty' = FALSE /\ vManip' = FALSE
  /\ entry' = "none" /\ startVer' = NoVer
  /\ silentLoss' = (silentLoss \/ lost)
  /\ UNCHANGED <<promptFrom, obj, nextVer, parent, kind>>

Lost == wVer \notin {startVer, Saved}

\* S18, S19, P6, P20: File > Close or the in-app Home link asks only when dirty.
YouCloseTheEditor ==
  /\ screen = "author"
  /\ IF dirty
       THEN screen' = "confirm" /\ UNCHANGED <<promptFrom, retrieval, obj, savedOf, entry, startVer, vManip, silentLoss>>
            /\ UNCHANGED defVars
       ELSE UNCHANGED savedOf /\ Leave(Lost)
  /\ Frame

\* P20: browser Back, reload or closing the tab leaves with no dialog; unsaved edits are lost.
YouLeaveByBrowserBackOrReload ==
  /\ screen = "author"
  /\ screen' = "closed" /\ wVer' = Saved /\ xVer' = NoVer /\ retrieval' = "paused" /\ dirty' = FALSE /\ NoHistory
  /\ vManip' = FALSE /\ entry' = "none" /\ startVer' = NoVer /\ silentLoss' = (silentLoss \/ Lost)
  /\ UNCHANGED <<promptFrom, obj, savedOf, nextVer, parent, kind>>
  /\ Frame

\* S19, P3.
YouChooseDontSave == screen = "confirm" /\ UNCHANGED savedOf /\ Leave(FALSE) /\ Frame
YouChooseSave     == screen = "confirm" /\ savedOf' = [savedOf EXCEPT ![obj] = wVer] /\ Leave(FALSE) /\ Frame

\* P4: Cancel keeps the editor, the edits and Undo as they were.
YouChooseCancel ==
  /\ screen = "confirm" /\ screen' = "author"
  /\ UNCHANGED <<promptFrom, retrieval, obj, savedOf, entry, startVer, vManip, silentLoss>> /\ UNCHANGED defVars
  /\ Frame

\* S65, S66: after a timeout and a new login the editor is paused on the saved definition; unsaved
\* edits are gone without a warning. Not a user leave, so silentLoss is unchanged.
YourSessionTimesOut ==
  /\ screen = "author"
  /\ wVer' = Saved /\ startVer' = Saved /\ xVer' = NoVer /\ retrieval' = "paused" /\ dirty' = FALSE /\ NoHistory
  /\ entry' = "url"
  /\ UNCHANGED <<screen, promptFrom, obj, savedOf, nextVer, parent, kind, vManip, silentLoss>>
  /\ Frame

BaseNext ==
  \/ YouOpenReport \/ YouOpenTheEditorUrl \/ YouAnswerThePrompts \/ YouCancelThePrompts
  \/ YouChangeTheViewInConsumption \/ YouResetTheReport \/ YouRepromptInConsumption \/ YouLeaveConsumption
  \/ YouClickEdit \/ YouResumeDataRetrieval \/ YouPauseDataRetrieval
  \/ YouAddToTheTemplate \/ YouRemoveOrMoveATemplateObject \/ YouEditAFilter \/ YouUndo \/ YouRedo
  \/ YouReExecuteInTheEditor \/ YouRepromptInTheEditor \/ YouSave \/ YouSaveAs
  \/ YouCloseTheEditor \/ YouLeaveByBrowserBackOrReload
  \/ YouChooseDontSave \/ YouChooseSave \/ YouChooseCancel \/ YourSessionTimesOut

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
