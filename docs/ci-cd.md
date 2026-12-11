# CI/CD

Der [GitHub-Actions-Workflow](../.github/workflows/ci-cd.yml) folgt dem [Release-Ablauf von opencode-agents-of-olymp](https://github.com/tobias-at-noser/opencode-agents-of-olymp/blob/7f351a02c4ba2affc183702d0b31bde826593432/.github/workflows/release.yml). Das Publish-Skript und seine Tests basieren auf derselben Vorlage und unterstützen auch den ersten Changelog-Eintrag ohne Vergleichslink.

- Pull Requests und Pushes führen zwei Prüfjobs aus: `test` installiert die Werkzeuge mit `npm ci` und prüft ESLint, TypeScript im Strict-Modus sowie die Release- und Spike-Tests mit `node:test` (Node.js 24). `bun-integration` führt die SQLite- und Workflow-Tests mit `bun:test` (Bun 1.4.5) sowie den API-Smoke im echten OpenCode v2.5.1 aus. Die Integrationstests schreiben auf dem lokalen Dateisystem des Runners unter `.session-tree/test`.
- Das Repository nutzt SHA-256-Git-Objekte. `actions/checkout` muss das Objektformat erkennen und das lokale Repository entsprechend initialisieren; die ursprüngliche v4 aus der Vorlage kann das nicht.
- Auf dem Standardbranch läuft der Release-Job erst, wenn beide Prüfjobs bestanden sind. Release Please aktualisiert im Release-PR die Version in `package.json` und `package-lock.json` sowie den Changelog. Nach dem Merge prüft das Publish-Skript die Dateien am Merge-Commit und erstellt den passenden `vX.Y.Z`-Tag und GitHub Release. Der getestete Stand muss den Merge-Commit enthalten. Das Root-Paket ist privat und wird nicht auf npm veröffentlicht.
- `0.0.0` in `package.json` und `.release-please-manifest.json` bedeutet, dass noch kein Release erstellt wurde. Sobald ein auslieferungsrelevanter Commit wie `feat:` oder `fix:` auf dem Standardbranch liegt, schlägt der erste Release-PR standardmässig `0.1.0` vor und legt `CHANGELOG.md` an. Release-PRs erst mergen, wenn der Stand veröffentlicht werden soll.

## Lokal prüfen

Voraussetzungen: Node.js 24 und Bun 1.4.5 auf `PATH`. Für die Host-Smokes zusätzlich OpenCode v2.5.1, für den PTY-Smoke auch Python 3.

```bash
npm ci
npm run lint
npm run typecheck
mkdir -p .session-tree/test
SESSION_TREE_TEST_PARENT="$PWD/.session-tree/test" npm test
HOST_TEST_TMPDIR="$PWD/.session-tree/test" npm run test:host:api
HOST_TEST_TMPDIR="$PWD/.session-tree/test" npm run test:host:tui
```

Der PTY-Smoke bleibt eine separate lokale Prüfung: Der API-Smoke prüft nicht, ob `/sessionbaum` und die Dialoge im Terminal funktionieren. Die Speichergarantien und der Host-Testumfang sind in [Phase 2](phase-2.md) beschrieben.

Standardmässig laden beide Host-Tests das lokale Root-Paket. Um stattdessen die Installation des veröffentlichten Stands mit leerem OpenCode-Cache zu prüfen, setze `HOST_TEST_PLUGIN=github:tobias-at-noser/opencode-decision-trees` vor den jeweiligen Testbefehl. Der lokale Checkout und der GitHub-Stand sollten dieselbe Version des Plugins enthalten.

## GitHub-Einstellung

Unter **Settings → Actions → General → Workflow permissions** muss **Allow GitHub Actions to create and approve pull requests** erlaubt sein. Für den Standardablauf ist kein zusätzliches Secret nötig. Wenn der CI-Lauf des automatisch erstellten Release-PRs auf Freigabe wartet, im PR auf **Approve workflows to run** klicken. Das ist vor dem Merge nötig, wenn Branch Protection einen erfolgreichen CI-Lauf verlangt.

Wenn Branch Protection Prüfjobs verlangt, `test` und `bun-integration` als Pflichtprüfungen auswählen.

## Commit-Konvention

[Conventional Commits](https://www.conventionalcommits.org/de/v1.0.0/) verwenden: `fix:` für Patch, `feat:` für Minor und `!` bzw. `BREAKING CHANGE:` für Major. Version und Changelog nach dem Bootstrap von Release Please aktualisieren lassen.
