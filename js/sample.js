/* Beispielprojekt: ein kleiner Roman-Entwurf, der zeigt, wie Notizen,
   Verknüpfungen, Beziehungen (Feld:: [[Notiz]]) und Tags zusammenspielen. */
(function () {
  'use strict';
  window.AutorSample = [
    {
      title: 'Das Haus am Deich', type: 'notiz', aliases: ['Startseite'],
      body: `# Arbeitstitel: Das Haus am Deich
Kriminalroman, etwa 300 Seiten. Erzählt in zwei Zeitebenen: heute und die Sturmflutnacht 1962.

## Kapitel
- [[Kapitel 1 – Ankunft]]
- [[Kapitel 2 – Sturmnacht]]
- [[Kapitel 3 – Das Geständnis]]

## Figuren
[[Lena Brandt]], [[Onkel Hinrich]], [[Greta Brandt]], [[Jonas Peters]], [[Marte Claasen]]

## Themen
[[Schuld und Schweigen]] und [[Die Flut als Motiv]]

Was noch ungeklärt ist, steht in [[Offene Fragen]].`
    },
    {
      title: 'Lena Brandt', type: 'figur', aliases: ['Lena'],
      body: `Restauratorin aus Hamburg, 34. Erbt das Fährhaus ihrer Großmutter und will es eigentlich nur verkaufen.

Nichte von:: [[Onkel Hinrich]]
Enkelin von:: [[Greta Brandt]]
Jugendfreund:: [[Jonas Peters]]
Wohnt in:: [[Altes Fährhaus]]

## Was sie will
Das Haus schnell loswerden und zurück in die Stadt.

## Was sie braucht
Die Wahrheit über die Nacht, in der ihre Großmutter verschwand.

## Wunde
Hat als Kind gelernt, dass man in ihrer Familie nicht fragt. #figurenentwicklung`
    },
    {
      title: 'Onkel Hinrich', type: 'figur', aliases: ['Hinrich', 'Hinrich Brandt'],
      body: `Krabbenfischer im Ruhestand, 78. Spricht wenig und sitzt jeden Abend im [[Dorfkrug Zum Anker]].

Bruder von:: [[Greta Brandt]]
Hütet:: [[Der Brief von 1962]]

War in der Sturmnacht 1962 der Einzige, der den Deich kontrollieren sollte. Hintergrund: [[Sturmflut 1962]].`
    },
    {
      title: 'Greta Brandt', type: 'figur', aliases: ['Greta'],
      body: `Lenas Großmutter. Gilt seit der Flutnacht 1962 als ertrunken.

Wohnte in:: [[Altes Fährhaus]]

Trug immer einen Bernsteinanhänger. Der taucht in [[Szene – Das Geständnis]] wieder auf. #überarbeiten`
    },
    {
      title: 'Jonas Peters', type: 'figur', aliases: ['Jonas'],
      body: `Fährmann, kennt Lena aus den Sommern ihrer Kindheit. Ruhig und hilfsbereit, aber er verschweigt, dass sein Vater 1962 den Deichschlüssel hatte.

Arbeitet am:: [[Hafen Wittsand]]
Verbündeter von:: [[Lena Brandt]]`
    },
    {
      title: 'Marte Claasen', type: 'figur', aliases: ['Marte'],
      body: `Wirtin im [[Dorfkrug Zum Anker]]. Erzählt jedem ihre Version der Geschichte, und die ändert sich jedes Mal ein bisschen.

Funktion im Plot: falsche Fährten legen.`
    },
    {
      title: 'Altes Fährhaus', type: 'ort', aliases: ['Fährhaus'],
      body: `Reetgedecktes Haus direkt am Deich, seit 1962 halb verfallen. Knarrende Dielen, ein zugemauerter Kamin.

## Sinneseindrücke
- Geruch: Salz, feuchtes Holz, kalter Rauch
- Geräusch: Wind im Reet, die Flut gegen die Steinkante`
    },
    {
      title: 'Dorfkrug Zum Anker', type: 'ort', aliases: ['Zum Anker', 'Dorfkrug'],
      body: `Die einzige Kneipe auf der Hallig. Hier laufen alle Gerüchte zusammen.

Wirtin:: [[Marte Claasen]]`
    },
    {
      title: 'Hafen Wittsand', type: 'ort', aliases: ['Wittsand'],
      body: `Kleiner Anleger, einmal am Tag fährt die Fähre zum Festland. Bei Sturm ruht der Verkehr und die Hallig ist abgeschnitten.

Siehe auch:: [[Die Flut als Motiv]]`
    },
    {
      title: 'Kapitel 1 – Ankunft', type: 'kapitel', aliases: [],
      body: `Lena kommt auf der Hallig an und will das Haus nur kurz besichtigen.

Szenen:: [[Szene – Überfahrt]], [[Szene – Der Brief im Kamin]]

Ziel des Kapitels: Fremdheit und Kälte, die Frage nach Greta in den Raum stellen.`
    },
    {
      title: 'Szene – Überfahrt', type: 'szene', aliases: [],
      body: `Ort:: [[Hafen Wittsand]]
Figuren:: [[Lena Brandt]], [[Jonas Peters]]

Jonas bringt Lena mit der letzten Fähre hinüber. Er erkennt sie sofort, sie ihn nicht.

- [ ] Dialog kürzen
- [x] Wetter vorbereiten: ein Sturm zieht auf`
    },
    {
      title: 'Szene – Der Brief im Kamin', type: 'szene', aliases: [],
      body: `Ort:: [[Altes Fährhaus]]
Figuren:: [[Lena Brandt]]
Fund:: [[Der Brief von 1962]]

Beim Aufbrechen des zugemauerten Kamins findet Lena eine Blechdose mit einem Brief ihrer Großmutter Greta. Die erste Zeile: „Wenn du das liest, hat Hinrich geschwiegen.“`
    },
    {
      title: 'Kapitel 2 – Sturmnacht', type: 'kapitel', aliases: [],
      body: `Rückblende in die Nacht vom 16. auf den 17. Februar 1962.

Szenen:: [[Szene – Sturmnacht im Krug]]
Recherche:: [[Sturmflut 1962]]

Erzählt aus der Sicht von [[Greta Brandt]].`
    },
    {
      title: 'Szene – Sturmnacht im Krug', type: 'szene', aliases: [],
      body: `Ort:: [[Dorfkrug Zum Anker]]
Figuren:: [[Greta Brandt]], [[Onkel Hinrich]]

Der Strom fällt aus. Hinrich will zum Deich, Greta hält ihn zurück. Marte, damals zwölf, beobachtet alles von der Treppe aus. #überarbeiten`
    },
    {
      title: 'Kapitel 3 – Das Geständnis', type: 'kapitel', aliases: [],
      body: `Szenen:: [[Szene – Das Geständnis]]
Thema:: [[Schuld und Schweigen]]

Das Kapitel bricht das Schweigen. Danach gibt es kein Zurück mehr zum Verkauf des Hauses.`
    },
    {
      title: 'Szene – Das Geständnis', type: 'szene', aliases: [],
      body: `Ort:: [[Altes Fährhaus]]
Figuren:: [[Lena Brandt]], [[Onkel Hinrich]]
Objekt:: [[Bernsteinanhänger]]

Hinrich legt den Bernsteinanhänger auf den Küchentisch. Mehr sagt er zuerst nicht.`
    },
    {
      title: 'Der Brief von 1962', type: 'objekt', aliases: ['Der Brief'],
      body: `Vergilbter Brief in einer Blechdose. Zwei Seiten, die zweite nur halb lesbar.

Geschrieben von:: [[Greta Brandt]]

Was die Leser erst in [[Kapitel 3 – Das Geständnis]] erfahren: Die zweite Seite hat Hinrich selbst herausgerissen.`
    },
    {
      title: 'Schuld und Schweigen', type: 'thema', aliases: [],
      body: `Das zentrale Thema. Jede Figur schweigt über etwas:
- Hinrich über die Nacht am Deich
- Jonas über seinen Vater
- Marte über das, was sie von der Treppe aus gesehen hat

Gegenbild:: [[Lena Brandt]]`
    },
    {
      title: 'Die Flut als Motiv', type: 'thema', aliases: ['Flut'],
      body: `Die Flut kommt zweimal: 1962 als Katastrophe, heute als Sturm, der die Hallig abschneidet.

Kommt vor in:: [[Kapitel 2 – Sturmnacht]], [[Szene – Überfahrt]]

Wasser steht für das, was zurückkommt, egal wie hoch man den Deich baut.`
    },
    {
      title: 'Sturmflut 1962', type: 'recherche', aliases: [],
      body: `Die Sturmflut in der Nacht vom 16. auf den 17. Februar 1962 traf die deutsche Nordseeküste schwer, besonders Hamburg. Mehr als 300 Menschen starben.

Für den Roman wichtig:
- Strom und Telefon fielen in der Nacht vielerorts aus
- Deiche brachen an vielen Stellen
- Halligen waren tagelang abgeschnitten

- [ ] Zeitzeugenberichte von den Halligen lesen
#recherche`
    },
    {
      title: 'Offene Fragen', type: 'notiz', aliases: [],
      body: `- [ ] Wer hatte 1962 den Deichschlüssel: Hinrich oder der Vater von Jonas?
- [ ] Wie viel weiß [[Marte Claasen]] wirklich?
- [ ] Braucht es [[Der Leuchtturmwärter]] als weiteren Zeugen?
- [x] Zeitebenen festlegen: heute und 1962`
    }
  ];
})();
