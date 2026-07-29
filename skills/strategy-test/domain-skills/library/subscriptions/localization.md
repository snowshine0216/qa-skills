**Purpose:** Locale-parameterised assertions against the subscription surface.
**Related:** [README.md](README.md), [create-and-edit-dialog.md](create-and-edit-dialog.md), [email-notification.md](email-notification.md), [schedule-and-recipients.md](schedule-and-recipients.md), [grid-and-row-actions.md](grid-and-row-actions.md), [bursting.md](bursting.md), [snapshot-and-create.md](snapshot-and-create.md), [rest-api.md](rest-api.md), [delivery-oracles.md](delivery-oracles.md), [entry-points.md](entry-points.md), [alerts.md](alerts.md)

## German string map for the Library 26.08 subscription surface, for locale-parameterised assertions. The critical trap: the subscription delivery type `Snapshot` is an IDENTITY string in German (unchanged loanword) while every sibling type in the same list IS localized (`Email`→`E-Mail`, `Alert`→`Benachrichtigung`, `File`→`Datei`, `Print`→`Drucken`, `Personal View`→`Persönliche Ansicht`, `History List`→`Historienliste`). An assertion of the shape "the localized label differs from the English label" therefore false-fails on `Snapshot`; prove the bundle is active from the surrounding chrome (column header `Typ`, dialog sections `INHALT`/`EMPFÄNGER`/`ZUSTELLUNG`) instead.

```text
Grid headers  : Subscription Name|Content|Type|Schedule|Next Delivery
              -> Abonnementname|Inhalt|Typ|Ablaufplan|Nächste Lieferung
Dialog columns: CONTENT|RECIPIENTS|DELIVERY -> INHALT|EMPFÄNGER|ZUSTELLUNG
Email Notification -> E-Mail-Benachrichtigung     Email Subject -> E-Mail-Betreff
Note -> Hinweis  (placeholder "Notiz hinzufügen (optional)")
Snapshot -> Snapshot   (IDENTITY — the trap)
Row actions: Run Now|Edit|Unsubscribe -> Jetzt ausführen|Bearbeiten|Abonnement beenden
Buttons    : Cancel|Save|Subscribe -> Abbrechen|Speichern|Abonnieren
Sidebar    : Subscriptions -> Abonnements ; Browse Folders -> Ordner durchsuchen
Dates reformat to dd.MM.yyyy HH:mm (01.08.2026 08:00), N/A renders as "–"
```

Evidence: BCIN-8194 Stage-5 LOC_German — German string map for the 26.08 subscription surface
