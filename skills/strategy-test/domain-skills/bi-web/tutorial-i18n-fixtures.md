**Purpose:** OOB non-ASCII attribute and folder fixtures shipped in MicroStrategy Tutorial — use these for i18n / non-ASCII display tests instead of authoring new fixtures.
**Related:** [./report-authoring.md](./report-authoring.md), [./object-browser.md](./object-browser.md), [../library/report-authoring.md](../library/report-authoring.md)

## OOB non-ASCII attribute fixtures in Tutorial

Contrary to the common assumption that MicroStrategy Tutorial ships ASCII-only schema objects, the project includes **German-named** attributes and folders under `Schema Objects > Attributes`. Use these for i18n / non-ASCII display tests without authoring new fixtures.

| Object | Path | Notes |
|---|---|---|
| `SGB-Trägerschaft` (attribute, `oid=F1A7DE2A423CACC029D24BB0472C63A7`) | Schema Objects > Attributes > SGB-Träger | Renders in Report Filter labels and browse panel |
| `Unterbeschäftigung_AST` (metric) | Schema Objects > Metrics | German underscore-suffixed metric |
| Folders: `00_Zeit`, `01_Bank`, `Berichtsmonat`, `Datenherkunft`, `Hierarchien`, `Rechtskreis` | Schema Objects subtree | Useful for folder-rendering i18n checks |

**Caveat:** The underlying warehouse table for `SGB-Trägerschaft` (`public.vd_dwh_traegerschaft_sgb`) does NOT exist, so running the report produces a SQL error. The report **saves and displays metadata correctly** (so the browse panel / Report Filter labels render the non-ASCII characters) but cannot return rows. For element-list non-ASCII fixtures, additional schema-level inspection is needed.

```javascript
// Detection recipe: scan FolderObjectBrowser for non-ASCII names
const items = Array.from(document.querySelectorAll('a, span'))
  .filter(e => e.closest('[id*=Object]') || e.closest('[id*=Folder]'));
const nonAscii = [...new Set(
  items.map(e => e.textContent.trim())
       .filter(t => t.length > 0 && t.length < 60 && /[^\x00-\x7F]/.test(t))
)];
// Returns: ['SGB-Träger', 'SGB-Trägerschaft', 'Unterbeschäftigung_AST', 'Hierarchien', ...]
```

## Capture anything new

Append to `../../drafts/inbox.md` if task IDs, network parameters, or new UI selectors are discovered.
