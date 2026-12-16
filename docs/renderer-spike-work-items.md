# P3 · Renderer-Spike und Library-Evaluation

Export aus TaskFibre. Übergeordnete Story: „P3 · Baumkarte und Tastaturprüfung in OpenChamber bereitstellen“ (`local:b7f73753-90c2-40f9-aad0-21f11e0eccc1`). Quelle: `proposal:0a0e1752-31b8-4b2b-987a-3682888c673d`.

## P3 · Gemeinsamen Renderer-Prüfstand im nativen Panel aufsetzen

**Quelle:** `local:bfe394c0-ee0c-40a4-8839-0ceb5ebf499c`

**Ergebnis:** Ein wiederverwendbarer Prüfstand für Renderer-Prototypen im schmalen nativen OpenChamber-Panel, mit gemeinsamer Baumprojektion, Fixtures, Testablauf und Messprotokoll.

**Fertig, wenn** der Prüfstand auf dokumentierter Host-Version reproduzierbar startbar ist, alle Kandidaten dieselben Eingaben und Aufgaben erhalten und das Messprotokoll UI-Zeiten getrennt von Modelllaufzeiten erfasst. Host-Einschränkungen aus P1 (`local:e789168d-79dd-4ea1-80c3-fce59b62c47f`) übernehmen; fehlende Angaben als offene Voraussetzung markieren, nicht den Host-Spike neu starten.

**Massgebliche Prüfbasis:** `local:4547d60c-e45f-4d3f-b3c0-9acc8bb59ad4` → „Gemeinsame Probe im schmalen Panel“.

## P3 · Fokus+Kontext-Lens mit Renderer-Kandidaten erproben

**Quelle:** `local:1c334433-a92e-4625-88f3-5137540c99ea`  
**Braucht:** Renderer-Prüfstand (`local:bfe394c0-ee0c-40a4-8839-0ceb5ebf499c`).

**Ergebnis:** Vergleichbare Minimalprototypen für die im Renderer-Dokument vorgesehenen Richtungen. Den gemeinsamen Renderer-Prüfstand verwenden.

**Fertig, wenn** je Richtung ein reproduzierbarer Panel-Lauf mit Befunden zu Lens, Fokuswechsel, Zoom-/Scrollgrenzen und Bedienbarkeit vorliegt oder ein Host-Blocker beziehungsweise der Grund für das Zurückstellen dokumentiert ist. Nur so viel Prüfablauf simulieren, wie die gemeinsame Probe benötigt; keine Kernintegration und kein Ausbau zur Produktionslösung.

**Massgebliche Prüfbasis:** `local:4547d60c-e45f-4d3f-b3c0-9acc8bb59ad4` (Kandidaten und Prüfschwerpunkte), `local:f968a908-8f67-4fba-a699-35f61d55ca6e` (Lens-Bedienung).

## P3 · Renderer-Bibliotheken vergleichen und Entscheidung vorbereiten

**Quelle:** `local:41d7f394-52fa-4ebb-9fe5-b91dbc6f4e42`  
**Braucht:** Lens-Prototypen und Panel-Läufe (`local:1c334433-a92e-4625-88f3-5137540c99ea`).

**Ergebnis:** Eine Vergleichsmatrix und eine begründete Empfehlung für P3 auf Basis der Lens-Prototypen und ihrer Panel-Läufe. Falls die Daten nicht ausreichen: fehlenden Nachweis und kleinsten nötigen Folgetest benennen.

**Fertig, wenn** die Matrix für jede Richtung die im Renderer-Dokument definierten Vergleichsdimensionen abdeckt, auf Messprotokolle und Blocker verweist und die Empfehlung erklärt, ob und unter welchen Bedingungen die Canvas-Reserve nötig wird. Die Empfehlung zur Entscheidung vorlegen; keine Bibliothek vorab festlegen und keine Produktionsintegration vornehmen.

**Massgebliche Prüfbasis:** `local:4547d60c-e45f-4d3f-b3c0-9acc8bb59ad4`.
