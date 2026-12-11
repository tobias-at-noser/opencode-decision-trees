# Session-Tree Plugin

Eigenständiges OpenCode-Plugin zur Untersuchung und Prüfung eines Inhaltsbaums. Der Workspace hält Baum und Prüfstand; OpenCode verwaltet die Session-Verläufe. OpenChamber und AI-Container sind keine Laufzeitvoraussetzungen. Stand: **Entwurfsprüfung**, keine Implementierungs- oder Laufzeitabnahme.

## 1. Baummodell, Sessions und Modellkontext

Der Baum beginnt mit einem beschriebenen Wurzelknoten. Inhaltsknoten haben stabile IDs und höchstens einen Elternknoten. Quellenreferenzen sind keine Baumkanten. Angenommene Inhalte, offene Vorschläge und widersprüchliche Alternativen erscheinen gemeinsam mit unterscheidbarem Status und Herkunft. Konkurrierende Vorschläge werden nicht still zusammengeführt; relevante Vorschläge im Modellkontext sind ausdrücklich als nicht angenommen gekennzeichnet.

Am Knoten eine Session beginnen oder eine beliebige noch verfügbare Arbeitssession dieses Knotens fortsetzen. Nur der Verlauf der gewählten Session wird verwendet. Der Startkontext umfasst den Wurzelpfad; Nachkommen werden bei Bedarf innerhalb des Startteilbaums nachgeladen. Vorschläge sind ausschließlich dort zulässig, nicht an lesbaren Vorfahren. Der bewusste Start genügt ohne erneute Quellenauswahl oder Bestätigung. Die Vorschau des Kontexts ist informativ.

Das Plugin bindet jeden Modelllauf automatisch an den aktuellen Baumstand. Nachladen bleibt auf demselben Lesestand; Änderungen fließen ab dem nächsten Lauf ein. Baumkontext und alte Nachrichten bleiben getrennt. Der Lesestand ist nachvollziehbar, aber nicht als historische Alternative auswählbar. Für Hinweise den tatsächlich gelesenen Kontext vergleichen; Struktur- und Bearbeitungsgrenzen separat prüfen.

Ein verschobener Knoten mit gleicher ID bleibt derselbe Anker. Fehlt der Anker, bleibt der vorhandene Verlauf zugänglich, weitere baumgebundene Läufe stoppen aber ohne automatisches Umhängen. Vorgeschlagene Knoten können vorläufige Anker sein. Nach ihrer Ablehnung bleiben der Verlauf und abhängige Vorschläge erhalten; letztere bleiben als vorläufig erkennbar, weitere baumgebundene Läufe stoppen.

Offen: Hinweise in der Session-Auswahl, Verhalten bei abweichendem Quellenumfang oder Modellziel sowie technische Realisierung des konsistenten Nachladens.

## 2. Untersuchung, Prüfung und Strukturänderungen

Wurzel beschreiben → per Preset untersuchen, auffächern oder vertiefen → prüfen → am angenommenen Stand weiterarbeiten oder ausgewählte Inhalte exportieren. Eine erneute Untersuchung am Baum oder Teilbaum führt in dieselbe Prüfung. Ablehnen, Ändern, Verdichten und Annehmen sind Prüfaktionen. „Geprüft“ heißt ausdrücklich abgenommen. Bloße und abgelehnte Vorschläge ändern den Prüfstatus nicht. Eine ausdrücklich gespeicherte Inhaltsänderung ohne Abnahme öffnet den Knoten wieder.

Der Kern validiert strukturierte Vorschläge unabhängig von Preset und Exportformat auf Typ, Pflichtfelder, Datentypen, Zielknoten und Quellen. Beim Schreiben prüft er die aktuellen Strukturgrenzen erneut, ohne den Lauf-Lesestand zu verändern. Die Inhaltsgrenze ist von OpenCode-Permissions für Tool-Aktionen getrennt. Inhalte und eigene Definitionen verleihen keine Rechte. Kein beliebiges Dateiziel aus Modelloutput; keine Shell- oder Schreibwerkzeuge für die Verdichtung. Annahme und Export erfordern ausdrückliche Nutzeraktion außerhalb des Modellpfads. Generierte Inhalte sicher darstellen; Logs standardmäßig ohne Nachrichteninhalte.

Freie Traversierung, Fortschritt und Liste offener Knoten bleiben unabhängig von optionaler Führung. Breitensuche kann helfen. Thematische Gruppierung über Äste hinweg ist optional und nicht für die Erstumsetzung erforderlich; angenommen wird einzeln.

Parallele Sessions dürfen überlappende Vorschläge erzeugen. Bei Annahme prüft dieselbe SQLite-Transaktion Basisrevisionen aller betroffenen Inhalte und Strukturbeziehungen sowie Zyklen und schreibt die gesamte Änderung inklusive Prüfstatus atomar. Dieselbe Annahme-ID wirkt auch bei Wiederholung nur einmal. Konsolidierung erzeugt eine Revision mit erhaltener Herkunft. Pruning ist reversibel, löscht keine Originalsessions und zeigt vor Annahme Auswirkungen auf Kinder, Verweise und Exportauswahl. Rücknahme erfolgt als Gegenänderung nur bei passenden Revisionen.

**Konfliktnachweis:** Verschieben eines betroffenen Kindes nach der Vorschau lässt den Baum unverändert. Konfliktstelle und neue Gesamtvorschau getrennt anzeigen und erst nach erneuter ausdrücklicher Annahme anwenden. Das gilt auch für wiederholte Konflikte und Teilkollisionen. Unbeteiligte Änderungen blockieren nicht; Rücknahme überschreibt keine neueren Änderungen.

### 2.1 Definitionsvertrag

- **Mitgeliefert:** „Allgemeine Untersuchung“ fragt nach Themen, offenen Fragen, Befunden und Alternativen. Typen: Ergebnis, Frage, Selektion und Diagramm. Wurzel und Prüfstatus sind Kernkonzepte, keine Typen.
- **Preset:** Stabile ID, Anzeigename und Untersuchungsfragen. Deklarativ, nicht versioniert. Ein ausdrücklich gestarteter Lauf verwendet die zu seinem Start aufgelöste Definition; Änderungen wirken erst beim nächsten ausdrücklich begonnenen Lauf und ändern bestehende Bäume nicht rückwirkend. Die ID dokumentiert Herkunft, nicht die damaligen Fragen. Optionale Abbruchgrenzen sind pluginweit.
- **Typ:** Stabile ID, Anzeigename, optional Beschreibung. Keine typspezifischen Pflichtfelder, Skripte, Rechte, Inhaltsformate oder Eltern-Kind-Regeln. Definitionen lösen weder Annahme noch Export aus.
- **Auflösung:** Je Definitionsart reservierter Namensraum für eingebaute IDs. Kollidierende eigene Einträge mit ID und Quelle zurückweisen. Mehrdeutige eigene IDs bis zur Korrektur nicht anbieten; keine Priorität nach Ladereihenfolge. Andere Definitionen und Baum bleiben nutzbar. Umbenennung ändert die ID nicht, eine neue ID bindet bestehende Knoten nicht um. Allgemeine Konfigurationspriorität bleibt offen und darf diesen Vertrag nicht umgehen.
- **Fehlender Typ:** ID erhalten und den Fehlhinweis getrennt vom Prüfstatus anzeigen, auch schreibgeschützt und nicht nur farblich. Kernfelder bleiben bearbeitbar, Prüfung und Export möglich; bestehende Vorschläge bleiben lesbar und prüfbar. Annahme darf die ID am bestehenden Knoten beibehalten, aber nicht neu zuweisen oder einen Knoten damit anlegen. In diesen Fällen die gesamte Annahme bis zur Wiederherstellung oder ausdrücklichen Korrektur blockieren.
- **Fehlendes Preset:** Herkunfts-ID erhalten. Nur erneute Anwendung blockieren und Fehler melden, kein stiller Ersatz. Ein anderes Preset ausdrücklich auswählen. Wiederherstellung derselben ID entfernt den Hinweis, ohne Annahme, Inhaltsrevision oder Untersuchung auszulösen.

**Definitionsnachweis am selben Testbaum:** Frischen Workspace mit eingebautem Preset starten und einen Teilbaum erneut untersuchen; Kollision und mehrdeutige eigene ID prüfen; benutzten Typ und benutztes Preset entfernen und neu starten; verbleibende Bearbeitbarkeit, Prüfstand, Anzeige, blockierte Annahme bzw. Wiederanwendung und Wiederherstellung prüfen.

## 3. Workspace, Quellen und Export

Baum und Prüfstand liegen in SQLite in einem eigenen, standardmäßig von Git ausgeschlossenen Bereich des beschreibbaren Workspace. Gespeichert werden IDs, Struktur, Inhalte, Revisionen, Prüfstatus, Vorschläge mit Basisrevisionen, gegebenenfalls Prüfposition und Quellenreferenzen. Schema-Migrationen vorsehen. Keine Transkripte oder laufenden Modellprozesse voraussetzen; Sessionende oder -löschung löscht den Baum nicht.

Die frühe Speicherzusage gilt nur für praktisch geprüfte, dauerhaft lokale Profile. OpenCode darf nativ oder im Container laufen. Mounts und Volumes sind nur bei konkret geprüftem dauerhaft lokalem Profil abgedeckt. Netzlaufwerke und gemeinsam von mehreren Hosts geöffnete Datenbanken sind nicht zugesagt. OpenCode-konformen Pfad, Binding, Journalmodus und Begleitdateien auf zugesagten Profilen prüfen. Scheitert Öffnen oder Anlegen der DB oder ihrer Begleitdateien, Schreibaktion abbrechen und Pfad sowie erkennbare Ursache melden; kein Ersatzpfad, keine Neuinitialisierung.

**Speichernachweis:** Nach Neustart bleibt auch offene Arbeit erhalten. Prozessabbruch vor Commit belässt den alten Stand; nach Commit vor Rückmeldung den neuen. Wiederholung und konkurrierende Schreibzugriffe hinterlassen keinen Doppel- oder Teilstand. Bei konkret zugesagtem lokalem Mount Wiederöffnung nach Container-Neuerstellung prüfen. Kein Backup-, Restore- oder Stromausfallnachweis.

**Quellenhinweise:** Fehlt die Session oder der konkrete Nachrichtenstand: „Die OpenCode-Nachrichten, auf denen dieses Ergebnis beruht, sind nicht mehr verfügbar. Du kannst das Ergebnis deshalb nicht mit den ursprünglichen Nachrichten abgleichen.“ Sind nur Nachrichten hinzugekommen: „Die ursprünglichen Nachrichten sind weiterhin verfügbar. Neuere Nachrichten aus der Session sind in diesem Ergebnis noch nicht berücksichtigt.“

**Export:** Der Workflow wählt Inhalte und übergibt Quellenhinweise gegebenenfalls als Inhalt. Vor dem Schreiben sind Inhalt und Ziel sichtbar. Der Export kennt weder Baum noch Revisionen, Prüfstatus oder Preset und prüft keine Quellen. Er gibt einmalig an die startende Session zurück oder persistiert außerhalb von OpenCode. Spätere Baumänderungen aktualisieren ihn nicht; der Export ist kein Backup.

## 4. Reihenfolge und Abnahme

Vor dem Ausbau parallel nur einen dünnen, wiederverwendbaren Kern-Durchstich mit minimaler schreibgeschützter Baumprojektion und den nativen Panel-Test umsetzen. Der ausführende Entwickler entscheidet über konkreten Umfang und Aufwanddeckel; keine feste Zahl oder Frist. Erst ausbauen, wenn OpenCode-Host-Test **und** nativer Panel-Test bestanden sind. Bei negativem oder offenem Panel-Befund UI-Optionen, Machbarkeit und Wirtschaftlichkeit neu bewerten; kein automatischer Fork oder Wechsel auf eine Begleitansicht.

| Nachweis | Bestehenskriterium |
|---|---|
| OpenCode-Host | Dieselbe ausgewählte Session vor und nach einer Baumänderung fortsetzen. Verlauf unverändert, Nachladen im laufenden Aufruf konsistent, Folgelauf mit frischem Kontext. Versionsmatrix mit geprüften und nicht unterstützten Aufrufwegen. |
| Natives OpenChamber-Panel | An dokumentierter Zielversion einen kleinen synthetischen Baum nativ rendern, Knoten auswählen, Status anzeigen und Aktualisierung sichtbar machen. Schnittstellengrenzen dokumentieren; keine produktionsreife Bearbeitung. |
| Kernworkflow | In regulärem OpenCode ohne OpenChamber die Wurzel anlegen, Preset anwenden, Prüfung nach Neustart fortsetzen und Teilbaum erneut untersuchen. Ablehnen, Ändern und Verdichten überschreiben keinen angenommenen Stand. Ausdrücklich annehmen, weiterarbeiten und Auswahl einmalig als Markdown ausgeben. Keine Archivierungs-, Backup- oder Restore-Abnahme. |
| Lesbare Baumansicht | Denselben Testbaum mit mindestens zwei Ebenen und gemischtem Prüfstatus schreibgeschützt ohne OpenChamber anzeigen. Struktur und Status entsprechen dem Kernstand. Die Statusübergänge aus Abschnitt 2 am selben Knoten nachweisen; Status textlich unterscheiden, Konflikte dem Vorschlag zuordnen. Detaildarstellung, Fassungsreihenfolge und Sonderfälle erneuter Prüfung sind keine frühen Kriterien. |

**Spätere Oberfläche:** Native Extension auf unterstützter Schnittstelle. Baumkarte als primäre Navigation am selben Kernstand. Lineare Tastaturprüfung mit Finden, Diff-Lesen, Zurückstellen und Fortsetzen an derselben Stelle. Fokus sichtbar, Status nicht nur farblich. Laufende Verdichtung blockiert Navigation nicht. UI-Antwortzeit und Bedienhandlungen getrennt von Modelllaufzeiten messen; Zielwerte nach dem Prototyp festlegen.

### 4.1 Phase 3.1: Shared-Service-Pilot für die Baumprojektion

**Pilotprofil:** Eine lokale OpenChamber-Instanz nutzt den registrierten Shared OpenCode Service, der das Session-Tree-Plugin für den Test-Worktree bereits geladen hat. Die Extension setzt dieses Profil für den Piloten voraus; sie schaltet OpenChamber nicht um. Der OpenChamber-Gastproxy bleibt unverändert: Er erlaubt den Ereignisstream, aber keine Plugin-RPC-Aufrufe. Der Plugin-RPC läuft getrennt davon über den offiziell unterstützten OpenCode-Client. Das Panel erhält weder Zugangsdaten noch direkten SQLite-Zugriff.

**Automatische Zuordnung:** Der Adapter findet den registrierten Dienst in seiner Laufzeitumgebung über `Service.discover()`. Das liefert einen Kandidaten, keine Liste laufender Server und keinen Nachweis, dass OpenChamber denselben nutzt. Fehlt ein Kandidat, wird kein Dienst gestartet. Weitere Kandidaten dürfen später ausschliesslich aus expliziter Betreiberkonfiguration stammen; keine Portsuche und kein Zugriff auf interne Hostdateien oder Host-Zugangsdaten.

1. Der Extension-Service öffnet über den Gastproxy den auf den Prüfereignistyp gefilterten OpenCode-Ereignisstream und wartet, bis die Verbindung bereit ist. Der erwartete Worktree stammt aus dem aktuellen Panelkontext; bei fehlender Location wird nicht geprüft.
2. Der Adapter ruft auf dem Kandidaten eine dedizierte Plugin-RPC-Methode mit expliziter Location und einem frischen, zufälligen Einmalwert auf. Die Methode darf keine Baum- oder Sessiondaten ändern. Sie veröffentlicht den Einmalwert als typisiertes Ereignis. Die Location kommt aus dem serverseitigen Ereigniskontext, nicht aus dem Nutzdatenfeld des Aufrufs. Das Ereignis enthält keine Baum- oder Gesprächsinhalte.
3. Erst wenn das Ereignis über den **OpenChamber-Gastproxy** mit passendem Einmalwert und erwarteter Location eintrifft, darf der Adapter die schreibgeschützte Baumprojektion vom bestätigten Kandidaten und Worktree lesen. Vor der Ausgabe bestätigt ein zweiter frischer Prüfwert dieselbe Verbindung. Ein erfolgreicher RPC-Aufruf, eine bekannte Session-ID oder ein gleicher Pfad allein genügt nicht. Bei mehreren expliziten Kandidaten wird separat geprüft; ohne eindeutigen Treffer bleibt der Baum gesperrt. Die Pilot-Implementierung prüft nur den registrierten Dienst.

Der Nachweis gilt nur für die aktuelle Verbindung und Location, nicht dauerhaft. Bei Workspace-Wechsel, Stream-Abbruch, Neustart oder entzogener Freigabe wird er verworfen; verspätete Antworten aus der alten Verbindung oder Location werden nicht angezeigt. Erneutes Öffnen oder gezieltes Aktualisieren prüft die Zuordnung neu. Bei Timeout, fehlendem Plugin oder nicht übereinstimmendem Ereignis zeigt das Panel «Live-Baum nicht verfügbar» statt eines vermeintlich leeren oder fremden Baums. Der Pilot erlaubt keine Schreibaktionen.

**Abnahme im echten Host:** Im TUI denselben Baum ändern, im offenen Panel dieselbe Knoten-ID und aktualisierte Revision sehen und die Auswahl behalten. Mit zwei Worktrees und unterscheidbaren Testdaten auch einen Wechsel während eines laufenden Abrufs prüfen. Ein zweiter Testserver mit gleichem Workspace-Pfad darf nicht als Treffer gelten. Nach Dienstneustart muss ein neuer Nachweis gelingen; bei fehlendem Plugin oder unterbrochenem Stream dürfen keine Baumdaten angezeigt werden. Der automatisierte Test mit echtem OpenCode v2.5.1 und installiertem OpenChamber-2.9.1-Gastproxy bestätigt das Plugin-Ereignis, die Baumprojektion und die Abweisung eines abweichenden Upstreams. Die Abnahme im installierten nativen Panel ist noch offen.

**Lokale Reproduktion:** OpenChamber mit «Use shared OpenCode service» betreiben. Das OpenCode-Plugin aus diesem Checkout im gewünschten Workspace [laden](phase-2.md#opencode-lokal-laden), bei Bedarf mit `/reload` neu einlesen und den Baum im TUI mit `/sessionbaum` öffnen. Die separat gebaute Extension `~/openchamber-extensions/session-tree-live-pilot` unter Settings → Extensions installieren, ihre Service- und OpenCode-Berechtigung freigeben und **Session Tree – Live-Pilot** in der Seitenleiste öffnen. «Aktualisieren» liest den Stand neu und hält die Auswahl im selben Worktree. Die angezeigte Revision beschreibt den zuletzt bestätigten Abruf, keinen fortlaufend synchronisierten Stand.

Schnittstellen: [OpenChamber-Gastproxy](https://github.com/openchamber/openchamber/blob/main/packages/sdk/GUEST_SERVICES.md#opencode-access) · [OpenCode-Client: Plugin-RPC und lokaler Dienst](https://opencode.ai/docs/build/client).

## 5. Verworfene Alternativen

| Bereich | Nicht gewählt und warum |
|---|---|
| Kontext und Sessions | Aufgabenabhängiger Startkontext: kleiner Startkontext hält Arbeit fokussiert und Kosten niedrig. Nur eine fortsetzbare Session: frühere Arbeitssessions bleiben auswählbar. Läufe erst nach Annahme: vorläufige Anker halten den Ablauf flexibel. |
| Definitionen | Skriptbare Presets erhöhen Komplexität. Starre Typkombinationen beschneiden die Organisation. Ein generischer Typ genügt nicht. Workspace-Überlagerung gleicher IDs stärkt den Vertrag nicht. Fehlenden Typ komplett schreibschützen hemmt den Arbeitsfluss. |
| Prüfung | Einzelne Empfehlungen ersetzen keine thematische Betrachtung. Schreibbereichsreservierung hemmt Parallelität. Nur ausblenden und querverweisen ersetzt keine reversiblen Strukturänderungen. Spontane Teilannahmen machen Operationen schwer nachvollziehbar. |
| Ablage | Ein gesperrter Snapshot delegiert weniger an SQLite. Keine pauschale oder vorgezogene Zusage zu Netzlaufwerken oder benannten Mount-Profilen. Nutzerweites Anwendungsdatenverzeichnis erschwert Workspace-Zuordnung; Ersatzpfade sind außerhalb des Umfangs. Nur angenommener Stand würde offene Arbeit verlieren. |
| Ausbau und UI | Weder den vollen Kern separat vorziehen noch nach Machbarkeitsprototypen strikt stoppen: ein gedeckelter Durchstich ist wiederverwendbar. Kein lokaler Begleitbefehl statt OpenCode-Plugin und keine Abnahme ohne Baumansicht. Native Extension bevorzugt statt Begleitansicht oder UI-Patch; Baumkarte statt Review-Ansicht als primärer Einstieg. |

## Herkunft

TaskFibre: Konzept `local:321a3a88-f6d1-42c8-8fb0-f549211c9c64`; Baummodell `local:114e7c6f-db50-4d3e-973e-df35c0bdda3d`; Prüfung `local:36f8b246-4261-4c90-a43b-9fbcb27e930d`; Definitionsvertrag `local:a69161f6-2904-4a4c-a97d-3d966a864d9d`; Ablage und Export `local:b0eaca47-6eda-411b-90db-976f4f750b0e`; Abnahme `local:31c61c4f-fdd0-4f10-af79-f234c15b66f2`.
