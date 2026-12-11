# Phase 2: Eigenständiger OpenCode-Kern

Basis: `fa67fe7` auf `origin/phase-1`; beide [Phase-1-Nachweise](phase-1.md) sind bestanden. OpenChamber, produktive native Oberfläche und Tastaturprüfung sind nicht Teil der Phase 2.

## Arbeitsplan

1. Persistente Workspace-Ablage und Wurzel → Vorschlag → Vorschau → atomare Annahme → lesbare Projektion als erster Schnitt.
2. Gewählte Arbeitssession an stabiler Knoten-ID binden; Presets, Vorschlagsgrenzen, Prüfung, Strukturänderungen und Markdown-Ausgabe auf demselben Kern aufbauen.
3. Den Kern mit Prozessabbrüchen und konkurrierenden Schreibern prüfen; denselben Testbaum für Kernworkflow und lesbare OpenCode-Projektion verwenden. Hostnachweis und lokale Speicherzusage getrennt dokumentieren.

## Speicherprofil und Reproduktion

- **Geprüft:** Linux x86-64 (WSL2), Container-Checkout auf lokalem ext4-Workspace-Volume (`findmnt -T .`: Mountpoint `/storage/live/project`). Die Prozess-/Migrationstests liefen auf demselben Volume, nicht in `/tmp`. Geprüft sind Wiederöffnung und Prozessneustart **im selben Container**. Container-Neuerstellung ist nicht nachgewiesen; dafür besteht keine Zusage, auch nicht für andere Mounts, Netzdateisysteme, hostübergreifenden Zugriff oder Stromausfälle. Kein Backup-/Restore-Nachweis.
- **Pfad:** `<Workspace>/.session-tree/workspace.sqlite`; lokal am Workspace, weder OpenCode-Session-Speicher noch OpenChamber. Der Projekt-Ignore sowie eine beim Anlegen erzeugte `.session-tree/.gitignore` schliessen den Arbeitsbereich aus. Fehler melden Pfad und Ursache; kein alternativer Speicherort. Neuere/inhaltlich unbekannte Schemata werden nicht überschrieben.
- **Binding im Kerntest:** `bun:sqlite`, Bun 1.4.5 / SQLite 3.54.1. `PRAGMA user_version` für transaktionale Migrationen (aktuell 2), eigener `application_id`, `journal_mode=DELETE`, `synchronous=FULL`, `busy_timeout=5000`. Beim Schreiben kann `workspace.sqlite-journal` vorhanden sein und nach Prozessabbruch bis zur Wiederöffnung liegen bleiben. Keine WAL-/SHM-Dateien im geprüften Profil. Schreibaktionen verwenden eine SQLite-Transaktion mit reserviertem Schreibzugriff (`BEGIN IMMEDIATE`); Kennungen, Vorschläge, Quellen, Vorschauen, Annahmequittungen und Baumrevisionen bleiben getrennt vom Host-Verlauf. Eine bereits vorhandene, leere Datenbank wird als Fehler gemeldet, nicht als neuer Workspace behandelt.

```bash
mkdir -p .session-tree/test
SESSION_TREE_TEST_PARENT="$PWD/.session-tree/test" npm run test:bun
git check-ignore .session-tree/workspace.sqlite .session-tree/workspace.sqlite-journal
```

`storage.test.ts`: Migration v1→v2; Öffnungs-/Journalfehler; Prozess per `SIGKILL` bei beobachteter Journaldatei und blockiertem Commit sowie nach erfolgreichem Commit vor Antwort; offene Arbeit und beide vollständigen Stände nach Wiederöffnung; zwei Prozesse mit derselben Annahme-ID sowie zwei konkurrierende Annahmen mit unterschiedlichen IDs für denselben Knoten. `workflow.test.ts`: eine Bauminstanz für Teilbaumgrenzen, konkurrierende Vorschläge, Statusübergänge, Konflikte nach Verschiebung, erneuten Konflikt, Nichtbeteiligte, reversible Strukturänderungen, Definitionen nach Neustart und einmalige Markdown-Ausgabe.

## Bediengrenzen

Der Modellpfad hat kein Recht auf Annahme oder Export. Die Strukturgrenze gilt sowohl am Lesestand als auch am aktuellen Stand beim Schreiben eines Vorschlags. Der Adapter attestiert die Nachrichten-IDs des ausgewählten OpenCode-Verlaufs beim Binden des Lesestands; der Kern akzeptiert keine anderen IDs aus der Vorschlagseingabe. Offene Vorschläge werden ausdrücklich als nicht angenommen geführt. Eine Konfliktantwort enthält Konfliktstellen und, sofern noch anwendbar, eine neue Gesamtvorschau mit neuer Annahme-ID. Die alte ID führt nicht zu einer erneuten Annahme. Ein fehlender/abgelehnter Anker wird nicht automatisch umgehängt. Gefährdete vorläufige Anker, Arbeitsvorschläge und vorbereitete Auswahlen gehören zur Pruning-Vorschau; eine Änderung ihrer Liste erfordert erneute Prüfung. Bereits vorbereitete Exporte bleiben Momentaufnahmen.

Der Exporter formatiert nur einen vorbereiteten Inhalt. Die Auswahl und das Ziel bleiben in der separaten Exportvorschau eingefroren; der Export wird nicht aktualisiert. Das TUI gibt Markdown einmalig als Klartext im Dialog der startenden Session aus, nicht als Chatnachricht oder Datei. Die Ausgabe ist keine atomare Transaktion über beide Speicher: Nach Ausgabefehler kann dieselbe Vorschau nicht nochmals ausgegeben werden; bei Bedarf ausdrücklich eine neue Vorschau anlegen. Verdichten ist in Phase 2 eine manuelle Prüfaktion auf ausgewählten Vorschlägen mit erhaltener Herkunft; sie startet keinen Modelllauf und bietet keine Werkzeuge an.

## OpenCode lokal laden

Das Plugin ist Opt-in. Server und TUI werden direkt aus den TypeScript-Entrypoints des Checkouts geladen, ohne separaten Build. In der OpenCode-Konfiguration des Ziel-Workspace ergänzen (andere Einträge beibehalten):

```json
{
  "plugins": [{ "package": "/absoluter/pfad/zum/checkout/plugin" }]
}
```

Im regulären OpenCode-TUI `/sessionbaum` öffnen. Über das Menü eine beschriebene Wurzel anlegen und die aktuelle Session an die angezeigte Knoten-ID binden. Ein normaler Prompt untersucht den gebundenen Teilbaum; Vorschläge erscheinen in derselben Prüfung. Erneute Untersuchung am Teilbaum: die Session am betreffenden Knoten öffnen oder eine neue Session binden, ein Preset wählen und normal prompten. `Baum anzeigen (schreibgeschützt)` liest den aktuellen Kernstand unabhängig vom Lesestand eines laufenden Prompts. Die Minimalbedienung benötigt weder OpenChamber noch ein installiertes Panel-Paket.

Eigene Definitionen können im Plugin-Eintrag über `options.definitions` an den Workspace übergeben werden. `types` nehmen `{ "id": "lokal.befund", "name": "Befund" }` an, `presets` etwa `{ "id": "lokal.fokus", "name": "Fokus", "questions": ["Was muss noch geprüft werden?"] }`. Optionales `source` hilft, Kollisionen zuzuordnen. `builtin.*` ist je Definitionsart reserviert.

## Hostnachweis und Versionsmatrix

Geprüft mit regulärem OpenCode v2.5.1, isoliertem Profil auf dem oben genannten ext4-Volume und deterministischem Provider auf Loopback; kein OpenChamber. Der TUI-Test verwendet genau dieselbe SQLite-Bauminstanz für Wurzelanlage, Preset-Bindung, Prompts, offene Prüfung vor/nach Serverneustart, schreibgeschützte Projektion, Annahme nach Konflikt, Markdown-Ausgabe und die erneute Untersuchung eines Teilbaums über die V2-API. Der Test legt für den Nachladevergleich einen synthetischen Kindknoten in einem separaten Bun-Prozess an und ändert dessen Inhalt während des ersten Modellaufrufs. Struktur-, Definitions- und weitere Review-Sonderfälle sind separat in der Kernintegration geprüft, nicht sämtlich über die TUI gefahren.

| Aufrufweg | Nachweis |
| --- | --- |
| Normale serielle TUI-Prompts (PTY), `/sessionbaum` | Bestanden. Pinned Read vor/nach externer Änderung; frischer Folgelauf; alter Verlauf unverändert; normaler Modellvorschlag bleibt offen. Gemischte Statusanzeige am selben Baum; Konflikt ohne Teilannahme und erneute ausdrückliche Entscheidung; keine Modellanfragen für Projektion, Annahme oder Markdown-Dialog. |
| Serielle V2-API-Prompts | Bestanden. Selbe Session mit altem und neuem Lesestand; nach Neustart zweite Session am Teilbaum ohne Vermischung, Vorschlag ausserhalb des Teilbaums abgewiesen; fehlender Anker erreicht den Provider nicht. |
| `run -s`, konkurrierende Prompts derselben Session, Queue/Steer, Retry, Fork, Kompaktierung, Reload während eines Laufs, andere Hostversionen | Nicht nachgewiesen und nicht als unterstützte Aufrufwege zugesagt. Ohne gültige Promptbindung und Ticket gibt es im gebundenen Lauf keinen Rückfall auf den Live-Baum. |

```bash
# OpenCode v2.5.1, Node.js, Bun und python3 auf PATH.
npm ci
mkdir -p .session-tree/test
HOST_TEST_TMPDIR="$PWD/.session-tree/test" npm run test:host:tui
HOST_TEST_TMPDIR="$PWD/.session-tree/test" npm run test:host:api
```

Alternativ akzeptiert die Testdatei `HOST_TEST_OPENCODE` und `HOST_TEST_BUN` als ausführbare Pfade. OpenCode kann beim Test unterhalb des Git-Checkouts Warnungen seiner eigenen Git-Snapshots melden; geprüft werden Tree-SQLite und Verlauf, nicht OpenCodes Git-Snapshots.
