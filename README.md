# Quiz-Lösungsviewer

**[Live-Version öffnen](https://quiz-loesungsviewer-smhsmw.fitwand4.chatgpt.site/)** · Direkt im Browser, auch auf dem iPad. Ohne Anmeldung oder Installation.

1. Sichtbare Kahoot-Frage einfügen und **Quiz suchen** wählen.
2. Passendes öffentliches Quiz öffnen und die Lösungen ansehen.

Öffentliches Kahoot ab der ersten sichtbaren Frage finden. Der Viewer vergleicht den Fragetext mit den ersten acht Ergebnissen des öffentlichen Katalogs und prüft auf Wunsch alle eingegebenen Antwortoptionen. Du wählst das passende Quiz anhand von Titel und Autor aus. Ein öffentlicher Quiz-Detail-Link lässt sich direkt öffnen.

Die Übersicht übernimmt die Reihenfolge der veröffentlichten Quizversion. Sie markiert richtige Auswahlantworten und zeigt akzeptierte Texte, Puzzle-Reihenfolgen und Slider-Zielwerte, soweit sie in den öffentlichen Daten vorliegen. Umfragen und Folien haben keinen Lösungsschlüssel. Änderungen und eine vom Host gemischte Spielreihenfolge können von der öffentlichen Version abweichen. Bei schlechter Übereinstimmung hilft eine weitere sichtbare Frage oder der direkte öffentliche Quizlink.

## Lokal starten

Mit Node.js ab Version 20 im Projektordner `npm start` ausführen und [die lokale Vorschau](http://127.0.0.1:8766/) öffnen. `npm test` prüft die Suche und die Formatierung ohne Internetzugriff. Die Suche selbst braucht eine Verbindung zum öffentlichen Kahoot-Katalog.

## Als GitHub-Repo öffentlich bereitstellen

Den Inhalt dieses Ordners als separates Repo hochladen. In Cloudflare unter **Workers & Pages → Create application → GitHub** das Repo verbinden. Den Worker `quiz-loesungsviewer` nennen, als Produktionsbranch `main` auswählen und den Deployment-Befehl `npx wrangler deploy` verwenden. Der Build-Befehl kann leer bleiben. Die Live-URL steht nach der Bereitstellung im Cloudflare-Dashboard. [Cloudflare-Dokumentation](https://developers.cloudflare.com/workers/ci-cd/builds/)

Das Frontend und der kleine Worker werden zusammen auf einer Domain bereitgestellt. GitHub Pages allein reicht hier nicht aus, weil der Kahoot-Katalog Browserzugriffe von fremden Domains blockiert. Der Worker liest ausschließlich die fest eingestellten öffentlichen Katalogressourcen und prüft die öffentliche Sichtbarkeit vor der Ausgabe. Er verwendet weder Spiel-PINs noch ein Kahoot-Login. Fragetext und eingegebene Optionen werden an die App gesendet, der Fragetext wird zur Suche an Kahoot weitergegeben. Der Viewer speichert keine Eingaben.

Die Suche verwendet die derzeit öffentlich erreichbare Katalogschnittstelle von Kahoot. Änderungen bei Kahoot können die Suche beeinträchtigen. [Kahoot Discover](https://support.kahoot.com/hc/en-us/articles/115002817607-Discover-ready-made-kahoots)
