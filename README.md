# OpenCode Decision Trees

**Session Tree** ist ein OpenCode-Plugin, mit dem du ein Thema als Baum untersuchst. Du bindest eine OpenCode-Session an einen Knoten und lässt den gewählten Teilbaum mit einem Preset untersuchen. Modellvorschläge bleiben offen, bis du sie prüfst und ausdrücklich annimmst. Ausgewählte Inhalte kannst du als Markdown ausgeben.

## Aus dem Repository installieren

Voraussetzungen: Git, **Node.js 24** mit npm und **OpenCode v2.5.1**. Ein separater Build und OpenChamber sind nicht nötig.

1. Klone das vollständige [GitHub-Repository](https://github.com/tobias-at-noser/opencode-decision-trees) und installiere die Laufzeitabhängigkeiten. Das Plugin benötigt neben `plugin/` auch `core/`.

   ```bash
   git clone https://github.com/tobias-at-noser/opencode-decision-trees.git
   cd opencode-decision-trees
   npm ci --omit=dev
   ```

2. Ergänze in der `opencode.json` des Ziel-Workspace den folgenden Eintrag. Ersetze den Beispielpfad durch den absoluten Pfad zum `plugin/`-Ordner im geklonten Repository und behalte bestehende Einträge bei:

   ```json
   {
     "plugins": [{ "package": "/absoluter/pfad/zu/opencode-decision-trees/plugin" }]
   }
   ```

3. Öffne im OpenCode-Terminal des Ziel-Workspace `/sessionbaum`. Lege eine beschriebene Wurzel an und binde die aktuelle Session an die angezeigte Knoten-ID. Wähle dabei ein Untersuchungspreset.
4. Sende einen normalen Prompt, etwa «Welche Optionen und offenen Fragen sollten wir untersuchen?». Prüfe die Vorschläge anschliessend über `/sessionbaum`. Mit **Baum anzeigen (schreibgeschützt)** siehst du den aktuellen Baumstand. Die Markdown-Ausgabe erscheint als Klartext im Dialog, nicht als Datei.

Baum und Prüfstand liegen in `<Workspace>/.session-tree/workspace.sqlite`, getrennt von den OpenCode-Sessionverläufen. Geprüft sind serielle Prompts im TUI und über die V2-API sowie die Wiederöffnung nach Prozessneustart im selben Container auf einem lokalen ext4-Volume. Weitere Grenzen beschreibt [Phase 2](docs/phase-2.md).

## Entwickeln und testen

Voraussetzungen: **Node.js 24** mit npm und **Bun 1.4.5** auf dem `PATH`.

```bash
npm ci
npm run lint
npm run typecheck
mkdir -p .session-tree/test
SESSION_TREE_TEST_PARENT="$PWD/.session-tree/test" npm test
```

`npm test` führt die Release- und Spike-Tests mit `node:test` und die SQLite- und Workflow-Tests mit `bun:test` aus. Für die [Host-Tests](docs/ci-cd.md#lokal-prüfen) brauchst du zusätzlich OpenCode v2.5.1, für den Terminaltest auch Python 3.

## Orientierung im Repository

- [`core/`](core/): Baum, Vorschläge, Prüfung, SQLite-Speicher und Markdown-Export.
- [`plugin/`](plugin/): OpenCode-Serveradapter, RPC und Terminaloberfläche.
- [`tests/`](tests/): Integrations- und Host-Tests.
- [`docs/`](docs/): [Funktionsentwurf](docs/session-tree-plugin.md), [Umsetzungsstand und Hostnachweis](docs/phase-2.md) und [CI/CD](docs/ci-cd.md).

Lizenz: [Apache 2.0](LICENSE).
