# Session-Tree Plugin: Umsetzungsbacklog

Markdown-Export aus TaskFibre. Backlog: `local:96f19929-b92e-4ac4-a881-9d641702bae4`. Fachliche Quelle: `local:321a3a88-f6d1-42c8-8fb0-f549211c9c64` und seine Dokumente. Die Stories ergänzen prüfbare Liefergegenstände, ersetzen das Konzept nicht.

**Reihenfolge** nach `local:31c61c4f-fdd0-4f10-af79-f234c15b66f2`: Phase 1 = dünner OpenCode-Durchstich mit minimaler schreibgeschützter Ansicht parallel zum nativen OpenChamber-Panel-Test. Phase 2 (frühe Abnahme) erst nach positivem Host- und Panel-Nachweis; bei negativem oder offenem Panel-Befund UI-Optionen, Machbarkeit und Wirtschaftlichkeit neu bewerten. Phase 3 = spätere OpenChamber-Oberfläche. Kein Aufwanddeckel oder Termin vorgegeben; der ausführende Entwickler legt den Umfang des Durchstichs fest.

## P1 · OpenCode-Session mit konsistentem Baumkontext fortsetzen

Story: `local:3f1abb53-84a7-4984-a454-31bebcb92c19`

Als Plugin-Entwickler möchte ich denselben OpenCode-Verlauf über eine Baumänderung hinweg fortsetzen, um den Kontextwechsel im regulären Host nachzuweisen.

**Abnahme:** In regulärem OpenCode (ohne OpenChamber) dieselbe Session vor und nach der Änderung nutzen. Alte Nachrichten bleiben unverändert; Nachladen im laufenden Aufruf bleibt am ursprünglichen Lesestand; der Folgelauf liest den neuen Stand. Versionsmatrix dokumentiert geprüfte und nicht unterstützte Aufrufwege.

Quelle: `local:114e7c6f-db50-4d3e-973e-df35c0bdda3d`, `local:31c61c4f-fdd0-4f10-af79-f234c15b66f2`.

## P1 → P2 · Gemeinsamen Baum schreibgeschützt anzeigen

Story: `local:eddb8aa3-6a6f-4002-b25e-f8935cd00f0f`

Als Nutzer möchte ich Baumstruktur und Prüfstatus ohne OpenChamber sehen, damit ich mich am tatsächlichen Kernstand orientieren kann.

**P1:** Minimale schreibgeschützte Projektion des Durchstichs anzeigen. **P2:** Denselben Testbaum wie bei der Kernabnahme mit mindestens zwei Ebenen und gemischtem Status zeigen. Struktur und Status stimmen mit dem Kern überein. Statusübergänge der Review-Story am selben Knoten sichtbar machen; Status textlich unterscheiden, Konflikte ihrem Vorschlag zuordnen. Fehlende Typdefinition nicht mit Prüfstatus verwechseln.

Quellen: `local:31c61c4f-fdd0-4f10-af79-f234c15b66f2`, `local:a69161f6-2904-4a4c-a97d-3d966a864d9d`.

## P1 · Natives OpenChamber-Panel erproben

Story: `local:e789168d-79dd-4ea1-80c3-fce59b62c47f`

Als Plugin-Entwickler möchte ich ein kleines natives Panel ausprobieren, damit die Eignung der Erweiterungsschnittstelle belegt ist.

**Abnahme:** Auf dokumentierter OpenChamber-Zielversion einen synthetischen Baum nativ rendern, einen Knoten auswählen, Status anzeigen und eine Aktualisierung sichtbar machen. Schnittstellengrenzen und Ergebnis festhalten; keine produktionsreife Bearbeitung.

Quelle: `local:31c61c4f-fdd0-4f10-af79-f234c15b66f2`.

## P2 · Baum und Prüfstand im Workspace wiederöffnen

Story: `local:f5c1a88f-680d-4c12-a148-ecc9bba2d28e`

Als Nutzer möchte ich nach Neustart einschließlich offener Vorschläge am selben Arbeitsstand weitermachen, auch wenn die erstellende Session nicht mehr existiert.

**Abnahme:** Beschriebene Wurzel, stabile IDs, Inhalte, Relationen, Revisionen, Prüfstand und Referenzen werden entsprechend dem Ablagevertrag in migrierbarem SQLite gespeichert und wieder geöffnet. Zielprofil mit Pfad, Binding, Journalmodus und Begleitdateien dokumentieren. Bei Öffnungs- oder Anlagefehler Ursache und Pfad melden; kein Ersatzpfad. Prozessabbrüche vor bzw. nach Commit hinterlassen den jeweiligen vollständigen Stand; Parallelzugriffe keinen Teilstand.

Quelle: `local:b0eaca47-6eda-411b-90db-976f4f750b0e`.

## P2 · Arbeitssessions am gewählten Knoten steuern

Story: `local:a1d66e5b-967e-4482-b704-46983be6ec33`

Als Nutzer möchte ich am gewählten Knoten neu beginnen oder gezielt eine frühere Arbeitssession fortsetzen, ohne fremde Verläufe einzumischen.

**Abnahme:** Nur der selektierte Verlauf wird genutzt; Wurzelpfad initial, Nachkommen bedarfsgerecht. Kein zusätzlicher Bestätigungsschritt. Stabile ID nach Verschiebung hält den Bezug. Fehlender oder abgelehnter Anker stoppt baumgebundene Läufe, ohne den Verlauf zu löschen oder umzuhängen; Vorschläge an vorläufigen Ankern bleiben nach Ablehnung als vorläufig erkennbar. Baut auf dem P1-Hostnachweis auf.

Quelle: `local:114e7c6f-db50-4d3e-973e-df35c0bdda3d`.

## P2 · Baum und Teilbaum mit deklarativen Definitionen untersuchen

Story: `local:01308c09-9a7f-4b6f-8b0d-938229555cab`

Als Nutzer möchte ich mit einem vorhandenen oder eigenen Preset einen Baum untersuchen und Teilbäume erneut untersuchen, damit neue Ergebnisse in derselben Prüfung landen.

**Abnahme:** Frischen Workspace mit Grunddefinitionen starten und denselben Testbaum erneut untersuchen. Reservierte und doppelte IDs gemäß Definitionsvertrag behandeln. Entfernen und Wiederherstellen eines benutzten Typs bzw. Presets nach Neustart nachweisen; bestehenden Inhalt und Herkunft erhalten, kein stiller Ersatz und keine automatische Revision.

Quelle und konkrete Testfälle: `local:a69161f6-2904-4a4c-a97d-3d966a864d9d`.

## P2 · Modellvorschläge validieren und Rechte trennen

Story: `local:bd6a0bdc-48eb-4f7d-8919-a91b8821b27e`

Als Nutzer möchte ich Modellvorschläge prüfen können, bevor sie den angenommenen Stand ändern oder einen Export auslösen.

**Abnahme:** Kernvalidierung von Struktur, Typ, Pflichtfeldern, Datentypen, Ziel und Quellen; Schreibgrenzen am aktuellen Stand erneut prüfen. Vorschlag außerhalb des Startteilbaums weist der Kern auch bei permissiven Host-Einstellungen ab. Modelloutput und Definitionen können keine Rechte, beliebigen Dateiziele, Annahme oder Export auslösen. Verdichtung erhält keine Shell-/Schreibwerkzeuge. Generierte Inhalte sicher rendern; Standardlogs enthalten keine Nachrichteninhalte.

Quelle: `local:36f8b246-4261-4c90-a43b-9fbcb27e930d`.

## P2 · Vorschläge prüfen und atomar annehmen

Story: `local:0e1270fd-b9bc-4766-9523-7910b02a03ee`

Als Prüfer möchte ich Vorschläge ablehnen, ändern, verdichten oder ausdrücklich annehmen, damit der angenommene Stand nicht unbeabsichtigt überschrieben wird.

**Abnahme:** Angenommenen Stand und offene bzw. widersprüchliche Vorschläge mit Herkunft unterscheiden. An demselben Knoten zeigen: Bloßer oder abgelehnter Vorschlag ändert den Prüfstatus nicht; ausdrücklich gespeicherte Inhaltsänderung ohne Abnahme setzt ihn auf offen. Annahme prüft betroffene Basisrevisionen und Zyklen und schreibt atomar inkl. Prüfstatus; erneute Annahme-ID hat keine zusätzliche Wirkung. Bei (auch erneutem oder partiellem) Konflikt keine Teiländerung; Konflikt und neue Gesamtvorschau getrennt, neuer ausdrücklicher Entscheid nötig. Unbeteiligte Änderung blockiert nicht.

Quelle: `local:36f8b246-4261-4c90-a43b-9fbcb27e930d`.

## P2 · Strukturänderungen nachvollziehen und zurücknehmen

Story: `local:eaa14a46-c915-417a-a1a9-bc9acdfc4905`

Als Prüfer möchte ich Strukturänderungen vor der Annahme überblicken und bei unverändert passenden Revisionen zurücknehmen können.

**Abnahme:** Konsolidierung als eigene Revision mit Herkunft; Pruning-Vorschau nennt Folgen für Kinder, Verweise und Exportauswahl. Originalsessions bleiben erhalten. Rücknahme ist eine Gegenänderung und überschreibt keine neuere Änderung. Annahme verwendet die atomare Review-Grenze der vorigen Story.

Quelle: `local:36f8b246-4261-4c90-a43b-9fbcb27e930d`.

## P2 · Ausgewählte Inhalte einmalig als Markdown ausgeben

Story: `local:c3dfd8d3-5e9b-4df6-9a06-1ce60e67fc33`

Als Nutzer möchte ich ausgewählte Inhalte mit verständlichen Quellenhinweisen einmalig ausgeben, um einen konkreten Stand weiterzugeben.

**Abnahme:** Der Workflow unterscheidet fehlenden referenzierten Nachrichtenstand von nur hinzugekommenen Nachrichten und verwendet die Hinweise aus dem Konzept. Auswahl und Ziel vor der Ausgabe zeigen. Erst auf ausdrückliche Nutzeraktion Markdown einmalig ausgeben. Exporter erhält Inhalt inkl. etwaiger Hinweise, kennt aber Baum und Quellen nicht; spätere Änderungen aktualisieren die Ausgabe nicht.

Quelle: `local:b0eaca47-6eda-411b-90db-976f4f750b0e`.

## P2 · Durchgängigen Kernworkflow abnehmen

Story: `local:e2934856-fcac-4def-9b3c-659deb26af6a`

Als verantwortlicher Entwickler möchte ich den frühen Kernworkflow am selben Testbaum nachweisen, damit das Zusammenspiel der Liefergegenstände überprüfbar ist.

**Abnahme:** In regulärem OpenCode ohne OpenChamber mit beschriebener Wurzel beginnen, ein Preset anwenden, nach Neustart die Prüfung fortsetzen, einen Teilbaum erneut untersuchen, prüfen, ausdrücklich annehmen, weiterarbeiten und eine Markdown-Auswahl einmalig ausgeben. Dieselbe Bauminstanz auch für die schreibgeschützte Abnahme verwenden. Kein Archivierungs-, Backup- oder Restore-Nachweis.

Quelle: `local:31c61c4f-fdd0-4f10-af79-f234c15b66f2`.

## P3 · Baumkarte und Tastaturprüfung in OpenChamber bereitstellen

Story: `local:b7f73753-90c2-40f9-aad0-21f11e0eccc1`

Als Prüfer möchte ich in OpenChamber über die Baumkarte navigieren und Vorschläge per Tastatur prüfen können.

**Abnahme:** Native Extension nutzt denselben Baumstand wie der Kern. Prüfer kann finden, Diff lesen, zurückstellen und an derselben Stelle fortsetzen. Fokus sichtbar, Status nicht nur farblich; Verdichtung blockiert die Navigation nicht. UI-Antwortzeit und Bedienhandlungen getrennt von Modelllaufzeiten messen; Zielwerte erst nach dem Prototyp festlegen.

Quelle: `local:31c61c4f-fdd0-4f10-af79-f234c15b66f2`.
