# Autor – Notizbuch für Romane

Ein Werkzeug zum Sammeln und Verknüpfen von Gedanken zu einem Roman, das sich wie Obsidian bedienen lässt. Figuren, Orte, Szenen und Ideen werden zu Notizen, die sich gegenseitig verlinken. Ein Graph zeigt, was zusammenhängt und wo noch etwas fehlt.

Läuft komplett im Browser, ohne Server und ohne Anmeldung.

## Starten

`index.html` im Browser öffnen. Das klappt per Doppelklick oder über einen kleinen lokalen Server:

```sh
python3 -m http.server 8000
# dann http://localhost:8000 öffnen
```

Auf dem Startbildschirm lädt **Beispielprojekt laden** einen kleinen Krimi-Entwurf mit 21 verknüpften Notizen. Daran sieht man am schnellsten, wie alles zusammenspielt.

## Funktionen

- **Notizen mit Verknüpfungen:** `[[Lena Brandt]]` verlinkt eine Notiz. Gibt es sie noch nicht, legt ein Klick sie an. Beim Tippen von `[[` schlägt das Tool passende Notizen vor.
- **Benannte Beziehungen:** `Wohnt in:: [[Altes Fährhaus]]` beschriftet die Verbindung. Die Beschriftung erscheint im Graph am Pfeil.
- **Notiztypen mit Farben:** Figur, Ort, Szene, Kapitel, Thema, Objekt, Recherche, Notiz. Jeder Typ hat eine eigene Farbe, in der Liste, im Text und im Graph.
- **Aliase:** Eine Figur kann mehrere Namen haben (`Lena`, `Lena Brandt`). Links auf jeden davon führen zur selben Notiz.
- **Rückverweise und unverlinkte Erwähnungen:** Zu jeder Notiz steht, welche Notizen auf sie verweisen und wo ihr Name vorkommt, ohne verlinkt zu sein. Ein Klick auf **Verlinken** macht daraus einen Link.
- **Lokaler Graph** neben jeder Notiz (1 oder 2 Schritte tief) und ein **globaler Graph** mit Filtern nach Typ, fehlenden Notizen und Notizen ohne Verknüpfung.
- **Karten-Ansicht:** Alle Notizen als Karten, nach Typ in Spalten. Eine Karte in eine andere Spalte ziehen ändert ihren Typ.
- **Umbenennen passt alle Links an**, wie in Obsidian.
- **Markdown:** Überschriften, Listen, Aufgaben `- [ ]`, **fett**, *kursiv*, `==markiert==`, Zitate, Code, `#tags`.
- **Schnellsuche** mit `Strg/⌘ + O`, Lesen/Bearbeiten mit `Strg/⌘ + E`, Graph mit `Strg/⌘ + G`.

## Daten und Obsidian

- Im Browser werden die Notizen im lokalen Speicher (`localStorage`) abgelegt. Als claude.ai-Artifact liegen sie privat im eigenen Konto.
- **Export** speichert alle Notizen als ZIP mit einer `.md`-Datei pro Notiz, sortiert in Ordner nach Typ und mit Frontmatter (`typ`, `aliases`). Das ZIP lässt sich entpacken und direkt als Obsidian-Vault öffnen.
- **Import** liest einzelne `.md`-Dateien oder ein ZIP, auch einen gezippten Obsidian-Vault. Der Typ wird aus dem Frontmatter, dem Ordnernamen (z. B. `Figuren/`, `Orte/`) oder einem Tag (`#figur`) erkannt.

## Aufbau

| Datei | Inhalt |
| --- | --- |
| `index.html` | Oberfläche |
| `css/app.css` | Gestaltung, helles und dunkles Farbschema |
| `js/app.js` | App-Logik: Notizen, Index, Ansichten, Import/Export |
| `js/markdown.js` | Links, Tags, Beziehungsfelder und sichere Markdown-Darstellung |
| `js/graph.js` | Graph mit d3-force |
| `js/store.js` | Speichern im Browser oder im claude.ai-Konto |
| `js/zip.js` | ZIP lesen und schreiben |
| `js/sample.js` | Beispielprojekt |
| `vendor/d3.v7.8.5.min.js` | [d3](https://d3js.org) (ISC-Lizenz, siehe `vendor/d3.LICENSE`) |
