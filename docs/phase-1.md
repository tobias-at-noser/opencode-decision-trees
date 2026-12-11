# Phase 1: Technischer Durchstich

Arbeitsbasis: Branch `phase-1` enthält Konzept und Stories aus `origin/main` sowie die lokale OpenCode-Konfiguration; `main` bleibt unverändert. Der Durchstich bleibt auf einen OpenCode-v2.5.1-Aufrufweg, ein SDK-Panel (OpenChamber 2.9.1) und das synthetische Fixture `spike/fixtures/tree.json` begrenzt. Keine persistente Baumablage, kein Produktiv-Provider, kein Fork.

## OpenCode ohne OpenChamber

Der Testadapter ist opt-in und wird nicht in der Projektkonfiguration aktiviert. Er verwendet die dokumentierten V2-Hooks `prompt` und `context`: Die Prompt-Zulassung markiert die Nachrichten-ID; der erste `context` für diese ID mit angebotenem Baumwerkzeug bindet den Testbaumstand. Ein Ticket pro Modellaufruf koppelt das schreibgeschützte Nachladen an den gebundenen Stand. Der nächste `context` derselben Session ersetzt oder löscht das Ticket; das Laufende selbst wird im Spike nicht verfolgt. Fehlende Bindung oder ein nicht mehr gültiges Ticket führt nicht zum Lesen des Live-Stands. Alte strukturierte Aufrufe und Ausgaben dieses Baumwerkzeugs werden nur aus der ausgehenden Modellkopie entfernt. Normaler Chattext bleibt erhalten, und die Session-Historie wird nicht umgeschrieben.

Kern prüfen: `node --test spike/tree.test.mjs` (hier Node v24.24.0 unter `/opt/tool-node/bin/node`).

**Schreibgeschützte Projektion – bestanden:** In einem isolierten `opencode --standalone` v2.5.1-Profil mit aktivem Plugin öffnete `/testbaum` den nativen TUI-Dialog. Angezeigt wurden `Revision A`, die Hierarchie ab `Testuntersuchung` und `Stichprobe [offen]`. Nach Änderung der Revisionsdatei zeigte der nächste Aufruf im selben TUI `Revision B` und `Stichprobe [geprüft]`. Der Dialog liest den aktuellen Kernstand per RPC, unabhängig vom Lesestand eines laufenden Prompts. Die Projektion benötigt kein Modell und schreibt nichts.

Manuelle Reproduktion: In einem isolierten Testverzeichnis eine Datei `revision` mit `A` oder `B` anlegen. In dessen `opencode.json` das Plugin als `{"plugins":[{"package":"/absoluter/pfad/zum/repo/spike/plugin","options":{"revisionFile":"/absoluter/pfad/zur/revision"}}]}` konfigurieren, `opencode --standalone` dort starten und `/testbaum` ausführen.

**Laufbindung und Verlauf – bestanden im seriellen TUI-Profil:** Der lokale Testprovider sah zuerst Revision A ohne den Nachkommeninhalt. Nach dem externen Wechsel auf B lieferte das Werkzeug noch `ALPHA` aus A, und der Modellrequest der Fortsetzung trug weiterhin A. Der nächste normale Prompt in derselben Session trug B, ohne den alten strukturierten Baum-Tool-Turn zu senden. Sein Werkzeugaufruf lieferte `BETA` aus B. Die zuvor gespeicherten Nachrichten stimmten nach ID und Inhalt unverändert mit der API-Abfrage vor dem zweiten Prompt überein.

Reproduktion: siehe [`spike/host-test.md`](../spike/host-test.md). Getestet: OpenCode-Client und -Server v2.5.1 mit normalem TUI-Prompt (PTY), isoliertem Profil und deterministischem lokalem Provider. Dieselbe serielle Folge bestand zusätzlich mit Prompts über die V2-API (`--api`). Nicht geprüft: CLI `run -s`, konkurrierende Prompts, Queue/Steer, Neustarts oder Reloads, Retry, Fork, Kompaktierung oder Hilfsaufrufe. Das sind keine nachgewiesenen Inkompatibilitäten.

## OpenChamber-Panel

Der lokale Extension-Prototyp liegt unter `~/openchamber-extensions/session-tree-spike`, gemäss OpenChamber-Konvention ausserhalb des Checkouts. Er nutzt den SDK-Panel-Beitrag (`contributes.panel`) und lädt das zum Build kopierte gemeinsame Fixture über das gebündelte Panel-Skript. Der Aktualisieren-Knopf wechselt lokal zwischen A und B und hält die ausgewählte Knoten-ID fest. Kein Service, kein Netzwerk- oder Workspacezugriff zur Laufzeit.

**Build und Paketvalidierung – bestanden:** OpenChamber-Webpaket und `@openchamber/sdk` 2.9.1; der SDK-Checker und zwei DOM-Tests waren erfolgreich. Die Tests simulieren SDK-Host-Ready und Klicks; sie ersetzen keinen Test im echten Host.

Build reproduzieren: `spike/fixtures/tree.json` als `panel/tree.json` in das lokale Extension-Paket kopieren. Im Paket `npm ci`, `npm run build`, `npm run check` und `npm test` ausführen. Das Paket enthält bereits das gebaute Skript zur lokalen Installation.

**Nativer Hosttest – bestanden (manuell bestätigt):** Der Nutzer meldete den beschriebenen Paneltest als erfolgreich. Reproduktion: Extension in einer extensionsfähigen OpenChamber-Oberfläche installieren und freigeben, „Session Tree Spike“ in der Seitenleiste öffnen, „Stichprobe“ auswählen und „Aktualisieren“ drücken. Abnahmekriterium: Wechsel von `ALPHA`/`offen` zu `BETA`/`geprüft` im selben offenen Panel bei unveränderter Auswahl und ohne Extension-Reload. Zielversion und Build-SDK: 2.9.1; die laufende App-Version wurde bei der manuellen Bestätigung nicht separat angegeben.

## Entscheid

Phase 1 ist abgeschlossen: Der OpenCode-Hostnachweis und der native OpenChamber-Paneltest sind bestanden. Damit ist die Voraussetzung für Phase 2 erfüllt; mit deren Umsetzung wurde noch nicht begonnen.
