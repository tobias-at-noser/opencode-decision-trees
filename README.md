# OpenCode Decision Trees

**Session Tree** ist ein OpenCode-Plugin, mit dem du ein Thema als Baum untersuchst. Du bindest eine OpenCode-Session an einen Knoten und lässt den gewählten Teilbaum mit einem Preset untersuchen. Modellvorschläge bleiben offen, bis du sie prüfst und ausdrücklich annimmst. Ausgewählte Inhalte kannst du als Markdown ausgeben.

## Direkt aus GitHub installieren

Voraussetzungen: **OpenCode v2.5.1** und Git. OpenCode installiert das Plugin direkt aus dem [GitHub-Repository](https://github.com/tobias-at-noser/opencode-decision-trees). Du musst weder das Repository manuell klonen noch npm, einen Build oder OpenChamber einrichten.

1. Ergänze in der `opencode.json` des Ziel-Workspace den folgenden Eintrag. Behalte andere Plugin-Einträge bei. Falls du Session Tree bereits über einen lokalen Pfad zu `plugin/` eingebunden hast, ersetze diesen Eintrag:

   ```json
   {
     "plugins": ["github:tobias-at-noser/opencode-decision-trees"]
   }
   ```

2. Öffne im OpenCode-Terminal des Ziel-Workspace `/sessionbaum`. Lege eine beschriebene Wurzel an und binde die aktuelle Session an die angezeigte Knoten-ID. Wähle dabei ein Untersuchungspreset.
3. Sende einen normalen Prompt, etwa «Welche Optionen und offenen Fragen sollten wir untersuchen?». Prüfe die Vorschläge anschliessend über `/sessionbaum`. Mit **Baum anzeigen (schreibgeschützt)** siehst du den aktuellen Baumstand. Die Markdown-Ausgabe erscheint als Klartext im Dialog, nicht als Datei.

Dieser Eintrag behält den zuerst installierten Stand bei. Mit `opencode plugin update github:tobias-at-noser/opencode-decision-trees` kannst du auf einen neueren Stand wechseln.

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

Wenn du einen lokalen Entwicklungsstand in OpenCode ausprobieren willst, verwende statt des GitHub-Eintrags den absoluten Pfad zur Repository-Wurzel (nicht zu `plugin/`).

## Orientierung im Repository

- [`core/`](core/): Baum, Vorschläge, Prüfung, SQLite-Speicher und Markdown-Export.
- [`plugin/`](plugin/): OpenCode-Serveradapter, RPC und Terminaloberfläche.
- [`tests/`](tests/): Integrations- und Host-Tests.
- [`docs/`](docs/): [Funktionsentwurf](docs/session-tree-plugin.md), [Umsetzungsstand und Hostnachweis](docs/phase-2.md) und [CI/CD](docs/ci-cd.md).

Lizenz: [Apache 2.0](LICENSE).
