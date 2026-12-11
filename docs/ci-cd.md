# CI/CD

Der [GitHub-Actions-Workflow](../.github/workflows/ci-cd.yml) folgt dem [Release-Ablauf von opencode-agents-of-olymp](https://github.com/tobias-at-noser/opencode-agents-of-olymp/blob/7f351a02c4ba2affc183702d0b31bde826593432/.github/workflows/release.yml). Das Publish-Skript und seine Tests basieren auf derselben Vorlage und unterstützen auch den ersten Changelog-Eintrag ohne Vergleichslink.

- Pull Requests und Pushes führen `npm test` mit Node.js 24 aus. Die Tests benötigen keine Installation von Abhängigkeiten und erfassen auch die `*.test.mjs`-Tests unter `spike/`, sobald diese im Branch liegen.
- Das Repository nutzt SHA-256-Git-Objekte. `actions/checkout` muss das Objektformat erkennen und das lokale Repository entsprechend initialisieren; die ursprüngliche v4 aus der Vorlage kann das nicht.
- Auf dem Standardbranch läuft der Release-Job erst nach bestandenen Tests. Release Please schlägt Versionsänderung und Changelog in einem Release-PR vor. Nach dessen Merge prüft das Publish-Skript die Dateien am Merge-Commit und erstellt den passenden `vX.Y.Z`-Tag und GitHub Release. Der getestete Stand muss den Merge-Commit enthalten. Das Root-Paket ist privat und wird nicht auf npm veröffentlicht.
- `0.0.0` in `package.json` und `.release-please-manifest.json` bedeutet, dass noch kein Release erstellt wurde. Sobald ein auslieferungsrelevanter Commit wie `feat:` oder `fix:` auf dem Standardbranch liegt, schlägt der erste Release-PR standardmässig `0.1.0` vor und legt `CHANGELOG.md` an. Release-PRs erst mergen, wenn der Stand veröffentlicht werden soll.

## GitHub-Einstellung

Unter **Settings → Actions → General → Workflow permissions** muss **Allow GitHub Actions to create and approve pull requests** erlaubt sein. Für den Standardablauf ist kein zusätzliches Secret nötig. Wenn der CI-Lauf des automatisch erstellten Release-PRs auf Freigabe wartet, im PR auf **Approve workflows to run** klicken. Das ist vor dem Merge nötig, wenn Branch Protection einen erfolgreichen CI-Lauf verlangt.

## Commit-Konvention

[Conventional Commits](https://www.conventionalcommits.org/de/v1.0.0/) verwenden: `fix:` für Patch, `feat:` für Minor und `!` bzw. `BREAKING CHANGE:` für Major. Version und Changelog nach dem Bootstrap von Release Please aktualisieren lassen.
