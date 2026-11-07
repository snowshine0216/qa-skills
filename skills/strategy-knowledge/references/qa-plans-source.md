# Collect one qa-plans run

```bash
bash skills/strategy-knowledge/scripts/run.sh collect \
  --source qa-plans --run BCIN-8171 \
  --qa-run /path/to/qa-plans/BCIN-8171/runs/2026-10-23-1405
```

`--run` is the run's feature folder name: the Jira key (`BCIN-8171`) or a per-platform
folder (`BCIN-8171-web`, lowercase slug). A per-platform folder keeps its own name in
staging and in the compile run (`BCIN-8171-web/<run-id>`), so platforms never share a
staging directory; its plan header must still name the base key. `--qa-run` is required for this source and
is refused for legacy sources. The path must be `<FEATURE>/runs/<run-id>`; run IDs
use letters, digits, dots, underscores and hyphens, starting with a letter or digit.
The shared context reader resolves the run's Plan link under the same feature,
verifies its Jira identity and reads the plan, split cases, live result index and
referenced finding Markdown. It accepts paused/running and partial runs without
claiming execution finished. Missing/malformed sources or escaping file links
fail clearly. It does not scan other runs or require sidecars, hashes or extra
source documents. All original source files and human decision cells stay intact.

Staging is `knowledge/raw/qa-plans/<FEATURE>/<run-id>/`. It retains feature-relative
paths (`test-plan.md`, `cases/`, `runs/<run-id>/...`) so links between collected
documents still resolve. Attachments and non-source files are omitted, including
screenshots and account files; attachment links become labels. Detected secrets
in referenced Markdown refuse the entire collect before staging. Local references
must stay inside the feature. A top-level `qa-plans-source.md` contains all collected
source text with links rebased for compilation, retaining findings and next actions.

A collect prepares every document before publishing the staged snapshot. Identical
source bytes are a no-op; a changed live run refreshes its own destination, including
human status/verdict edits. The previous snapshot is restored if publication fails.
Multiple runs have independent destinations.
The command never edits source snapshots, compiles articles or changes a human gate.

The advisory names the exact next command:

```bash
bash skills/strategy-knowledge/scripts/run.sh compile \
  --source qa-plans --run BCIN-8171/2026-10-23-1405
```

Compilation reads that run's complete source projection through the existing
compiler prompt size policy. It emits the normal compiler manifest. Article review
and promotion retain their existing contracts. Legacy collection and compilation
inputs keep their previous behavior.
