----------------------- MODULE ReportWorkingInstance -----------------------
(***************************************************************************)
(* Base model: one Library report working instance (Phase 1B, B2).        *)
(* Sources: rows S<n> of docs/plans/2026-11-24-formal-coverage-base-model/ *)
(* sources.md and live probes P<n> (probes.md there, tec-l-1183620,        *)
(* 2026-11-24). Behaviors no probe settled stay CONSTANTS.                 *)
(*                                                                         *)
(* Definitions are versions. Every edit allocates a new version whose      *)
(* parent is the current one, so undo, save, close and execute work on     *)
(* versions. A feature module EXTENDS this module, keeps its own state in  *)
(* the record "ext", and makes its edits through FeatureEdit; it never     *)
(* re-implements template, execute, undo, save or close. It reads its own  *)
(* value at any version through the parent chain, as TVal does here.       *)
(*                                                                         *)
(* Feature hooks (R1, bound in the cfg; base-only cfgs bind the defaults): *)
(*   Denied(a)      the feature forbids base action a in this state        *)
(*   SaveStep(a, t) what base save action a persists to object t           *)
(*   AnswerStep(f)  what answering the prompts does to the definition      *)
(*                                                                         *)
(* Build stamp: probes P1-P20 ran 2026-11-24 on tec-l-1183620. The build   *)
(* was not recorded: the UI shows no version and /api/status returns none. *)
(* Rerun the probes (probes.md beside this file) when the build changes.  *)
(* Contract version: R1 (2026-11-24).                                      *)
(***************************************************************************)
EXTENDS Naturals, Sequences

CONSTANTS
  Prompted,          \* fixture shape: the report has prompts (S2)
  MaxVer,            \* model bound: definition versions in one behavior
  MaxUndo,           \* model bound: undo depth (the product's limit is 20, P12)
  CarriedIsUnsaved,  \* open: do consumption sort/page-by changes carried by Edit (P2) count as unsaved?
  AddClearsUndo,     \* open: adds never arm Undo (P10); does an add also clear an armed history?
  WithTemplate,      \* fixture shape: a report template object "tmpl" exists (S6, S45)
  ExtInit,           \* initial values of the feature record; base-only cfg binds NoExt
  Denied(_),         \* feature veto: Denied(a) forbids base action a now; base-only cfg binds NoDenial
  SaveStep(_, _),    \* save hook: SaveStep(a, tgt) persists for save action a; base-only cfg binds SaveWorking
  AnswerStep(_)      \* answer hook: AnswerStep(from) is the definition effect of answering a prompt opened
                     \* for reason from; base-only cfg binds KeepDefinition

NoVer == 0
Vers  == 1..MaxVer
Objs  == {"orig", "copy", "tmpl"}   \* "tmpl" exists only when WithTemplate
NoObj == "none"                     \* save target of a report created from a template and never saved
Kinds == {"none", "saved", "template", "filter", "carried", "feature"}
Min(a, b) == IF a < b THEN a ELSE b

VARIABLES
  screen,      \* "closed" | "prompt" | "consume" | "author" | "confirm" (S1, S2, S19)
  promptFrom,  \* why the prompt dialog is open: "none" | "open" | "consume" | "resume" | "reprompt"
  retrieval,   \* editor data retrieval "paused" | "on" (S23); consumption always shows data (S25)
  obj,         \* save target: the object Save writes; Save As retargets it to the copy (S49); NoObj before a first save (S45)
  source,      \* the object the working instance was created from; Save and Save As keep it (P11: no reload)
  savedOf,     \* saved definition version per object (NoVer = object does not exist)
  tmplOf,      \* per object: flagged as a report template (S55: template flag saved with the report)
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

sessionVars == <<screen, promptFrom, retrieval, obj, source, savedOf, tmplOf, entry, startVer, vManip, silentLoss>>
defVars     == <<wVer, xVer, dirty, undoS, redoS, nextVer, parent, kind>>
baseVars    == <<sessionVars, defVars>>
allVars     == <<baseVars, ext>>

NoExt == {[modal |-> FALSE]}

\* Hook defaults for base-only cfgs.
NoDenial(a) == FALSE
\* Save stores the working definition. Save As writes the copy with "Set as Template" unchecked (Inference:
\* the dialog default); in-place Save keeps the target's flag.
\* A SaveStep sets exactly savedOf, tmplOf, nextVer, parent, kind and ext; the save action owns the rest.
SavedFlag(a, tgt)    == tmplOf' = [tmplOf EXCEPT ![tgt] = IF a = "YouSaveAs" THEN FALSE ELSE @]
StoreWorking(a, tgt) == savedOf' = [savedOf EXCEPT ![tgt] = wVer] /\ SavedFlag(a, tgt) /\ UNCHANGED <<nextVer, parent, kind>>
SaveWorking(a, tgt)  == StoreWorking(a, tgt) /\ UNCHANGED ext
\* Answering runs the definition as it is. An AnswerStep sets exactly wVer, nextVer, parent, kind, dirty and ext.
KeepDefinition(from) == UNCHANGED <<wVer, nextVer, parent, kind, dirty, ext>>

\* Every base action names itself: no feature dialog is open and the feature does not forbid it.
Allowed(a) == ~ext.modal /\ ~Denied(a)
Frame(a)   == Allowed(a) /\ UNCHANGED ext

RECURSIVE TVal(_)
\* Template-and-filter content at version v: the latest version on v's chain that changed it.
TVal(v) == IF kind[v] \in {"saved", "template", "filter", "carried"} THEN v ELSE TVal(parent[v])

\* The object whose saved definition the instance is compared with: the save target, or the source
\* template before the first save.
Target          == IF obj = NoObj THEN source ELSE obj
Saved           == savedOf[Target]
Live            == screen = "author" /\ retrieval = "on"
UnsavedDef      == wVer # Saved
UnsavedTemplate == TVal(wVer) # TVal(Saved)
\* The BCFR-6858 family state, exported for feature modules.
ExecutedUnsavedTemplate == Live /\ xVer = wVer /\ UnsavedTemplate

TypeOK ==
  /\ screen \in {"closed", "prompt", "consume", "author", "confirm"}
  /\ promptFrom \in {"none", "open", "consume", "resume", "reprompt"}
  /\ retrieval \in {"paused", "on"}
  /\ obj \in Objs \cup {NoObj} /\ source \in Objs /\ savedOf \in [Objs -> Vers \cup {NoVer}] /\ savedOf["orig"] # NoVer
  /\ tmplOf \in [Objs -> BOOLEAN] /\ savedOf[source] # NoVer
  /\ wVer \in Vers /\ xVer \in Vers \cup {NoVer} /\ startVer \in Vers \cup {NoVer}
  /\ dirty \in BOOLEAN /\ vManip \in BOOLEAN /\ silentLoss \in BOOLEAN
  /\ Len(undoS) <= MaxUndo /\ Len(redoS) <= MaxUndo
  /\ nextVer \in Vers /\ kind \in [Vers -> Kinds] /\ parent \in [Vers -> Vers \cup {NoVer}]
  /\ entry \in {"none", "edit", "url", "new"}

\* Start: the report exists, saved as version 1; with WithTemplate a template object also exists, with the
\* same content (version 1) for simplicity; nothing is open.
Init ==
  /\ screen = "closed" /\ promptFrom = "none" /\ retrieval = "paused"
  /\ obj = "orig" /\ source = "orig"
  /\ savedOf = [o \in Objs |-> IF o = "orig" \/ (o = "tmpl" /\ WithTemplate) THEN 1 ELSE NoVer]
  /\ tmplOf = [o \in Objs |-> o = "tmpl" /\ WithTemplate]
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

\* For feature modules: a definition edit made by a feature action. undo: "arm" (like a chip removal, P10),
\* "keep" (like an add, P10) or "clear" (like a filter edit, S39); marks: whether it marks the report dirty.
\* The feature sets ext' itself, typically ext.<field>[NewVer].
FeatureEditAs(undo, marks) ==
  /\ screen = "author" /\ Alloc("feature")
  /\ CASE undo = "arm"   -> undoS' = Push(undoS, wVer) /\ redoS' = <<>>
       [] undo = "clear" -> NoHistory
       [] OTHER          -> UNCHANGED <<undoS, redoS>>
  /\ dirty' = (dirty \/ marks) /\ RunIfLive
  /\ UNCHANGED sessionVars
\* The usual case: an undoable edit that marks the report dirty.
FeatureEdit == FeatureEditAs("arm", TRUE)
\* For feature modules: a feature dialog opens or closes and nothing else changes.
FeatureOverlay == UNCHANGED baseVars
\* For feature modules and the base: the editor page reloads on the save target (as a direct /edit URL, P1):
\* paused, the saved definition, Undo empty, not dirty. A new instance, so the source is the target.
\* Unsaved edits it drops count as a silent loss (INV_NOLOSS). The feature sets ext' itself.
EditorReload ==
  /\ obj # NoObj
  /\ screen' = "author" /\ promptFrom' = "none" /\ wVer' = Saved /\ startVer' = Saved /\ xVer' = NoVer
  /\ retrieval' = "paused" /\ dirty' = FALSE /\ NoHistory /\ entry' = "url" /\ source' = obj /\ vManip' = FALSE
  /\ silentLoss' = (silentLoss \/ (wVer \notin {startVer, Saved}))
  /\ UNCHANGED <<obj, savedOf, tmplOf, nextVer, parent, kind>>

-----------------------------------------------------------------------------
\* Opening and consumption

\* S1, S2, S3: a fresh open creates an instance from the saved definition and runs it, after the
\* prompt page for a prompted report.
YouOpenReport ==
  /\ screen = "closed"
  /\ \E o \in Objs :
       /\ savedOf[o] # NoVer
       /\ obj' = o /\ source' = o /\ wVer' = savedOf[o]
       /\ IF Prompted
            THEN screen' = "prompt" /\ promptFrom' = "open" /\ xVer' = NoVer
            ELSE screen' = "consume" /\ promptFrom' = "none" /\ xVer' = savedOf[o]
  /\ retrieval' = "on" /\ dirty' = FALSE /\ NoHistory /\ vManip' = FALSE
  /\ entry' = "none" /\ startVer' = NoVer
  /\ UNCHANGED <<savedOf, tmplOf, nextVer, parent, kind, silentLoss>>
  /\ Frame("YouOpenReport")

\* P1, S7: a direct /edit URL opens a new paused instance on the saved definition.
YouOpenTheEditorUrl ==
  /\ screen = "closed"
  /\ \E o \in Objs : savedOf[o] # NoVer /\ obj' = o /\ source' = o /\ wVer' = savedOf[o] /\ startVer' = savedOf[o]
  /\ screen' = "author" /\ retrieval' = "paused" /\ xVer' = NoVer /\ dirty' = FALSE /\ NoHistory
  /\ entry' = "url" /\ vManip' = FALSE
  /\ UNCHANGED <<promptFrom, savedOf, tmplOf, nextVer, parent, kind, silentLoss>>
  /\ Frame("YouOpenTheEditorUrl")

\* S6, W3: Create New > Report from a template opens the editor on an instance created from the template,
\* paused with an empty grid (Data Pause Mode) or run (Data Retrieval Mode, Strategy One March 2026). S45: the
\* report has no object until its first save. Inference: not dirty until the first edit (probe P14 not run).
\* Inference (as Resume, S26): running a prompted template asks the prompts first.
YouCreateAReportFromATemplate ==
  /\ screen = "closed" /\ WithTemplate
  /\ obj' = NoObj /\ source' = "tmpl" /\ wVer' = savedOf["tmpl"] /\ startVer' = savedOf["tmpl"]
  /\ \E r \in {"paused", "on"} :
       IF r = "on" /\ Prompted
         THEN screen' = "prompt" /\ promptFrom' = "resume" /\ retrieval' = "paused" /\ xVer' = NoVer
         ELSE screen' = "author" /\ promptFrom' = promptFrom /\ retrieval' = r
              /\ xVer' = IF r = "on" THEN savedOf["tmpl"] ELSE NoVer
  /\ dirty' = FALSE /\ NoHistory /\ entry' = "new" /\ vManip' = FALSE
  /\ UNCHANGED <<savedOf, tmplOf, nextVer, parent, kind, silentLoss>>
  /\ Frame("YouCreateAReportFromATemplate")

\* S2, S61: Apply runs the report. P18: an editor re-prompt keeps unsaved template edits and clears Undo.
\* AnswerStep: what the answers do to the definition (default: nothing; a feature may allocate a version).
YouAnswerThePrompts ==
  /\ screen = "prompt"
  /\ screen' = IF promptFrom \in {"open", "consume"} THEN "consume" ELSE "author"
  /\ retrieval' = "on" /\ promptFrom' = "none"
  /\ IF promptFrom = "reprompt" THEN NoHistory ELSE UNCHANGED <<undoS, redoS>>
  /\ UNCHANGED <<obj, source, savedOf, tmplOf, entry, startVer, vManip, silentLoss>>
  /\ Allowed("YouAnswerThePrompts") /\ AnswerStep(promptFrom)
  /\ xVer' = wVer'

\* S60, P11: Cancel keeps everything. Cancel on the first prompt of an open returns to Library
\* (observed in the D6 M1 run: it left the report URL).
YouCancelThePrompts ==
  /\ screen = "prompt"
  /\ screen' = CASE promptFrom = "open" -> "closed" [] promptFrom = "consume" -> "consume" [] OTHER -> "author"
  /\ promptFrom' = "none"
  /\ UNCHANGED <<retrieval, obj, source, savedOf, tmplOf, entry, startVer, vManip, silentLoss>> /\ UNCHANGED defVars
  /\ Frame("YouCancelThePrompts")

\* S13, S70, P2: sort, page-by or view filter in consumption change the instance, not the definition.
YouChangeTheViewInConsumption ==
  /\ screen = "consume" /\ ~vManip
  /\ vManip' = TRUE
  /\ UNCHANGED <<screen, promptFrom, retrieval, obj, source, savedOf, tmplOf, entry, startVer, silentLoss>> /\ UNCHANGED defVars
  /\ Frame("YouChangeTheViewInConsumption")

\* W2, S64: Reset returns to the original report; on a prompted report it re-prompts.
YouResetTheReport ==
  /\ screen = "consume" /\ vManip
  /\ vManip' = FALSE
  /\ IF Prompted THEN screen' = "prompt" /\ promptFrom' = "consume" ELSE UNCHANGED <<screen, promptFrom>>
  /\ UNCHANGED <<retrieval, obj, source, savedOf, tmplOf, entry, startVer, silentLoss>> /\ UNCHANGED defVars
  /\ Frame("YouResetTheReport")

\* S58: consumption re-prompt.
YouRepromptInConsumption ==
  /\ screen = "consume" /\ Prompted
  /\ screen' = "prompt" /\ promptFrom' = "consume"
  /\ UNCHANGED <<retrieval, obj, source, savedOf, tmplOf, entry, startVer, vManip, silentLoss>> /\ UNCHANGED defVars
  /\ Frame("YouRepromptInConsumption")

\* S44: consumption has no Save, so leaving it asks nothing.
YouLeaveConsumption ==
  /\ screen = "consume"
  /\ screen' = "closed" /\ wVer' = Saved /\ xVer' = NoVer /\ vManip' = FALSE /\ retrieval' = "paused"
  /\ UNCHANGED <<promptFrom, obj, source, savedOf, tmplOf, dirty, undoS, redoS, nextVer, parent, kind, entry, startVer, silentLoss>>
  /\ Frame("YouLeaveConsumption")

-----------------------------------------------------------------------------
\* Entering and working in the editor

\* P2: Edit keeps the live consumption instance (renderMode), data on, sort and page-by carried.
YouClickEdit ==
  /\ screen = "consume"
  /\ screen' = "author" /\ retrieval' = "on" /\ entry' = "edit" /\ vManip' = FALSE /\ NoHistory
  /\ IF vManip
       THEN Alloc("carried") /\ xVer' = NewVer /\ startVer' = NewVer /\ dirty' = CarriedIsUnsaved
       ELSE startVer' = wVer /\ UNCHANGED <<wVer, xVer, nextVer, parent, kind, dirty>>
  /\ UNCHANGED <<promptFrom, obj, source, savedOf, tmplOf, silentLoss>>
  /\ Frame("YouClickEdit")

\* S26, S27, S39, P6: Resume runs the report (prompting first on a never-run prompted instance),
\* clears Undo, and marks the report dirty by itself.
YouResumeDataRetrieval ==
  /\ screen = "author" /\ retrieval = "paused"
  /\ NoHistory /\ dirty' = TRUE
  /\ IF Prompted /\ xVer = NoVer
       THEN screen' = "prompt" /\ promptFrom' = "resume" /\ UNCHANGED <<retrieval, xVer>>
       ELSE retrieval' = "on" /\ xVer' = wVer /\ UNCHANGED <<screen, promptFrom>>
  /\ UNCHANGED <<obj, source, savedOf, tmplOf, wVer, nextVer, parent, kind, entry, startVer, vManip, silentLoss>>
  /\ Frame("YouResumeDataRetrieval")

\* P6, S39: Pause is offered only with data on; it clears the grid and Undo and does not clear dirty.
YouPauseDataRetrieval ==
  /\ Live
  /\ retrieval' = "paused" /\ xVer' = NoVer /\ NoHistory
  /\ UNCHANGED <<screen, promptFrom, obj, source, savedOf, tmplOf, wVer, dirty, nextVer, parent, kind, entry, startVer, vManip, silentLoss>>
  /\ Frame("YouPauseDataRetrieval")

\* P10: adding an object (context menu or drag) never arms Undo; P7: with data on it runs at once.
YouAddToTheTemplate ==
  /\ screen = "author" /\ Alloc("template")
  /\ IF AddClearsUndo THEN NoHistory ELSE UNCHANGED <<undoS, redoS>>
  /\ dirty' = TRUE /\ RunIfLive
  /\ UNCHANGED sessionVars
  /\ Frame("YouAddToTheTemplate")

\* P10, P12: removing a chip or pivoting arms Undo; P7: with data on it runs at once.
YouRemoveOrMoveATemplateObject ==
  /\ screen = "author" /\ Alloc("template")
  /\ undoS' = Push(undoS, wVer) /\ redoS' = <<>> /\ dirty' = TRUE /\ RunIfLive
  /\ UNCHANGED sessionVars
  /\ Frame("YouRemoveOrMoveATemplateObject")

\* S34, S39: a report or view filter edit (Apply when live) runs and clears Undo.
YouEditAFilter ==
  /\ screen = "author" /\ Alloc("filter")
  /\ NoHistory /\ dirty' = TRUE /\ RunIfLive
  /\ UNCHANGED sessionVars
  /\ Frame("YouEditAFilter")

\* P12: Undo and Redo replay the change and refresh the grid.
YouUndo ==
  /\ screen = "author" /\ undoS # <<>>
  /\ wVer' = Head(undoS) /\ undoS' = Tail(undoS) /\ redoS' = Push(redoS, wVer) /\ dirty' = TRUE
  /\ xVer' = IF retrieval = "on" THEN Head(undoS) ELSE xVer
  /\ UNCHANGED <<nextVer, parent, kind>> /\ UNCHANGED sessionVars
  /\ Frame("YouUndo")

YouRedo ==
  /\ screen = "author" /\ redoS # <<>>
  /\ wVer' = Head(redoS) /\ redoS' = Tail(redoS) /\ undoS' = Push(undoS, wVer) /\ dirty' = TRUE
  /\ xVer' = IF retrieval = "on" THEN Head(redoS) ELSE xVer
  /\ UNCHANGED <<nextVer, parent, kind>> /\ UNCHANGED sessionVars
  /\ Frame("YouRedo")

\* P9: Re-Execute is disabled while paused; with data on it runs and clears Undo.
YouReExecuteInTheEditor ==
  /\ Live
  /\ xVer' = wVer /\ NoHistory
  /\ UNCHANGED <<wVer, dirty, nextVer, parent, kind>> /\ UNCHANGED sessionVars
  /\ Frame("YouReExecuteInTheEditor")

\* S58.
YouRepromptInTheEditor ==
  /\ Live /\ Prompted
  /\ screen' = "prompt" /\ promptFrom' = "reprompt"
  /\ UNCHANGED <<retrieval, obj, source, savedOf, tmplOf, entry, startVer, vManip, silentLoss>> /\ UNCHANGED defVars
  /\ Frame("YouRepromptInTheEditor")

\* P15, S46, S47: in-place Save keeps data on and the instance, clears dirty and Undo. S45: a report that
\* was never saved has no in-place Save (File > Save opens Save As). SaveStep: what is persisted.
YouSave ==
  /\ screen = "author" /\ obj # NoObj
  /\ dirty' = FALSE /\ NoHistory
  /\ UNCHANGED <<screen, promptFrom, retrieval, obj, source, entry, startVer, vManip, silentLoss>>
  /\ UNCHANGED <<wVer, xVer>>
  /\ Allowed("YouSave") /\ SaveStep("YouSave", obj)

\* S49, P11: Save As writes the copy, retargets saves to it, clears dirty and keeps Undo. The instance is
\* reused (P11: no reload), so its source stays. S45: the first save of a new report is a Save As.
YouSaveAs ==
  /\ screen = "author"
  /\ obj' = "copy" /\ dirty' = FALSE
  /\ UNCHANGED <<screen, promptFrom, retrieval, source, entry, startVer, vManip, silentLoss>>
  /\ UNCHANGED <<wVer, xVer, undoS, redoS>>
  /\ Allowed("YouSaveAs") /\ SaveStep("YouSaveAs", "copy")

-----------------------------------------------------------------------------
\* Leaving the editor

\* P3: leaving returns to where you entered. From Edit: consumption on a new instance of the saved
\* definition. From the URL or a new report: Library. Reopening shows the saved definition.
Rebind == source' = IF obj = NoObj THEN source ELSE obj
\* o: the save target after leaving (obj, or the copy a first save just wrote).
Leave(lost, o) ==
  /\ LET t == IF o = NoObj THEN source ELSE o IN
       IF entry = "edit"
         THEN screen' = "consume" /\ wVer' = savedOf'[t] /\ xVer' = savedOf'[t] /\ retrieval' = "on"
         ELSE screen' = "closed" /\ wVer' = savedOf'[t] /\ xVer' = NoVer /\ retrieval' = "paused"
  /\ NoHistory /\ dirty' = FALSE /\ vManip' = FALSE
  /\ entry' = "none" /\ startVer' = NoVer
  /\ obj' = o /\ source' = IF o = NoObj THEN source ELSE o
  /\ silentLoss' = (silentLoss \/ lost)
  /\ UNCHANGED promptFrom
\* Leave does not own savedOf, tmplOf, nextVer, parent, kind: the caller (or its SaveStep) sets them.
NoSave == UNCHANGED <<savedOf, tmplOf, nextVer, parent, kind>>

Lost == wVer \notin {startVer, Saved}

\* S18, S19, P6, P20: File > Close or the in-app Home link asks only when dirty.
YouCloseTheEditor ==
  /\ screen = "author"
  /\ IF dirty
       THEN screen' = "confirm"
            /\ UNCHANGED <<promptFrom, retrieval, obj, source, savedOf, tmplOf, entry, startVer, vManip, silentLoss>>
            /\ UNCHANGED defVars
       ELSE NoSave /\ Leave(Lost, obj)
  /\ Frame("YouCloseTheEditor")

\* P20: browser Back, reload or closing the tab leaves with no dialog; unsaved edits are lost.
YouLeaveByBrowserBackOrReload ==
  /\ screen = "author"
  /\ screen' = "closed" /\ wVer' = Saved /\ xVer' = NoVer /\ retrieval' = "paused" /\ dirty' = FALSE /\ NoHistory
  /\ vManip' = FALSE /\ entry' = "none" /\ startVer' = NoVer /\ silentLoss' = (silentLoss \/ Lost) /\ Rebind
  /\ UNCHANGED <<promptFrom, obj, savedOf, tmplOf, nextVer, parent, kind>>
  /\ Frame("YouLeaveByBrowserBackOrReload")

\* S19, P3. S45: on a never-saved report, Save in this dialog is a Save As: it writes the copy, a feature
\* veto on "YouSaveAs" also applies, and the SaveStep sees a = "YouSaveAs".
SaveTarget == IF obj = NoObj THEN "copy" ELSE obj
ChooseSaveAs == IF obj = NoObj THEN "YouSaveAs" ELSE "YouChooseSave"
YouChooseDontSave == screen = "confirm" /\ NoSave /\ Leave(FALSE, obj) /\ Frame("YouChooseDontSave")
YouChooseSave ==
  /\ screen = "confirm"
  /\ Allowed("YouChooseSave") /\ ~Denied(ChooseSaveAs) /\ SaveStep(ChooseSaveAs, SaveTarget)
  /\ Leave(FALSE, SaveTarget)

\* P4: Cancel keeps the editor, the edits and Undo as they were.
YouChooseCancel ==
  /\ screen = "confirm" /\ screen' = "author"
  /\ UNCHANGED <<promptFrom, retrieval, obj, source, savedOf, tmplOf, entry, startVer, vManip, silentLoss>> /\ UNCHANGED defVars
  /\ Frame("YouChooseCancel")

\* S65, S66: after a timeout and a new login the editor is paused on the saved definition; unsaved
\* edits are gone without a warning. Not a user leave, so silentLoss is unchanged. Inference (S65/S66 cover
\* saved reports only): a never-saved report comes back paused on its template, still new.
YourSessionTimesOut ==
  /\ screen = "author"
  /\ wVer' = Saved /\ startVer' = Saved /\ xVer' = NoVer /\ retrieval' = "paused" /\ dirty' = FALSE /\ NoHistory
  /\ entry' = (IF obj = NoObj THEN entry ELSE "url")
  /\ Rebind
  /\ UNCHANGED <<screen, promptFrom, obj, savedOf, tmplOf, nextVer, parent, kind, vManip, silentLoss>>
  /\ Frame("YourSessionTimesOut")

BaseNext ==
  \/ YouOpenReport \/ YouOpenTheEditorUrl \/ YouCreateAReportFromATemplate \/ YouAnswerThePrompts \/ YouCancelThePrompts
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
\* Check-only VIEW (R1): the pre-R1 variables. With WithTemplate = FALSE the base must reach exactly the pre-R1
\* state counts (13,218 non-prompted, 20,899 prompted), showing the contract change kept base behavior.
PreR1View == <<screen, promptFrom, retrieval, obj, savedOf, wVer, xVer, dirty, undoS, redoS, nextVer, parent, kind,
               entry, startVer, vManip, silentLoss, ext>>

ChartView == <<screen, promptFrom, retrieval, UnsavedTemplate, xVer = wVer, dirty, vManip, entry>>
=============================================================================
