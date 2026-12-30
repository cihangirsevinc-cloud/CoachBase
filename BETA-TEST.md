# Squad2Turf · Geschlossene Beta B3.23

Die Web-App ist für eingeladene Tester mit erfundenen Mannschaften und Spielern vorgesehen. Bitte keine Daten Minderjähriger, privaten Fotos, echten Kassenbuchungen oder Zugangsdaten für Tests verwenden. Bestehende Mannschaften und Konten bleiben unangetastet.

## Automatisierte Prüfung

Mit Node.js 22 oder neuer im Projektverzeichnis `node --test tests/*.cjs` starten. Alle Tests laufen lokal mit simulierten Daten. Sie verschicken weder Nachrichten noch E-Mails. Die Programme prüfen unter anderem die getrennte Passwortvergabe, den Mannschaftswechsel, die Sichtbarkeit der Schnellzugriffe, die Zuordnung zu Kalender oder Spieltag und das Verhalten bei Verbindungsverlust.

## Zugang und Datenschutz in B3.23

- Nur eingeladene volljährige Personen ab 18 Jahren aufnehmen. Vor der Einladung die Regeln und den [Entwurf für Datenschutz und Impressum](rechtliches.html) bereitstellen. Vor externen Einladungen alle offenen Angaben prüfen und vervollständigen. Keine Daten realer Spieler, Minderjähriger, Gesundheitsdaten, privaten Bilder oder echten Zahlungsdaten verwenden.
- Die Bestätigung ist eine Selbstauskunft und keine amtliche Altersprüfung. Beim Anmelden ohne Häkchen darf keine Anmeldung angefordert werden. Im Passwort-Reset muss die Abfrage ausgeblendet sein. Bei einer neuen Einladung darf der Einmalcode erst nach dem Häkchen und einer ausdrücklichen Bestätigung eingelöst werden. Bei alten Sitzungslinks ist die Bestätigung vor dem Speichern des Passworts erforderlich.
- Eine bereits angemeldete Person sieht die Regeln, wenn die aktuelle Bestätigung für dieses Konto im Tab fehlt. Vor der Bestätigung bleiben Mannschaftsdaten verborgen. Abmelden muss möglich bleiben. Bei gesperrtem Sitzungsspeicher erneut bestätigen. Ein wiederkehrender Tab darf nicht die Bestätigung für ein anderes Konto übernehmen.
- Die Hinweisseite in allen drei Sprachen öffnen. Impressum, Widerspruchsrecht, Kontaktfelder und Frist prüfen. Die Sprachauswahl dort verändert keine Kontoeinstellungen. Die App bittet nur auf ausdrückliche Anforderung um Push-Berechtigung.
- [Ablauf nach Beta-Ende](STORE-READINESS.md#löschplan-für-die-beta) mit dem tatsächlichen Enddatum und der Testleitung abstimmen.

## Feedback in B3.22

- Nach der Anmeldung unter „Mehr“ → „Feedback geben“ eine Kategorie auswählen. Die Testleitung sieht eingegangene Meldungen im Supabase Table Editor unter `public.beta_feedback`. Nach `created_at` absteigend sortieren. Nur Personen mit Projektzugriff können dort Meldungen anderer Konten lesen. Die Trainerrolle allein gibt keinen Zugriff. Es gibt keine automatische Weiterleitung per E-Mail oder in den Teamchat.
- Die Kategorien sind Fehler (`bug`), Idee (`idea`) und Sonstiges (`other`). Die App erfasst Kategorie, Text, App-Version, Sprache, Konto-ID und eine zufällige Meldungs-ID. Die Datenbank setzt die Uhrzeit. Keine Namen, Kontaktdaten, Codes oder Einladungslinks in den Text schreiben. Die Erkennung typischer Link- und Adressmuster ist unvollständig.
- Zwischen 5 Zeichen ohne Leerraum und 1500 Zeichen insgesamt eingeben. Eine Meldung pro Konto und UTC-Kalenderminute ist möglich. Bei fehlender Bestätigung im selben Formular erneut versuchen. Das Schließen verwirft den Entwurf. Bereits gestartete Übermittlungen können trotzdem ankommen.
- Die eigene Meldung erscheint im Datenexport unter „Mehr“ → „Konto & Daten“. Beim Löschen des Kontos werden die zugehörigen Meldungen entfernt. Keine realen Konten zum Prüfen löschen.
- Die automatischen Browserprüfungen verwenden fiktive Nachrichten. Der PostgreSQL-Test verwendet die echte Feedback-Migration, ein vereinfachtes Abbild der Mannschaftsregeln und simulierte Sitzungen in einer kurzlebigen, lokalen Datenbank. Er wird in der CI in beiden Zeitzonen ausgeführt. Niemals die Testdatei `tests/roles.sql` im Produktivprojekt ausführen.
- Vor dem Gruppentest mit freigegebenem Testkonto eine fiktive Meldung senden, Eingang in Supabase und eigenen Export prüfen. Mit zweitem Testkonto sicherstellen, dass sie in dessen Export fehlt.

## Sprachauswahl in B3.21

- Im Teamchat je eine Testnachricht pro Sprache anzeigen. DE → TR → EN wechseln. Original einblenden und wieder ausblenden. Entwurf, Autor, Uhrzeit und Lesestand prüfen. [Sprachpakete und Grenzen](TRANSLATION.md)
- In der Kopfzeile vor und nach der Anmeldung die Flagge neben DE, EN und TR prüfen, auch auf kleinen Displays.
- Für „Mannschaftstraining“, „Spiel gegen FC Musterstadt“ und „Passspiel und Torabschluss“ die Anzeige in Start, Details und Kalender vergleichen. Bei „Mannschaftstraining U19“ bleibt die Altersklasse erhalten. Gegnernamen bleiben gleich. Der Editor zeigt den gespeicherten Originaltitel.
- Nach der Anmeldung die Sprache wechseln. Das gleiche Testkonto auf einem zweiten Gerät ohne vorherige Sprachauswahl öffnen. Die Sprache muss übernommen werden. Die [E-Mail-Vorlagen](supabase/templates/README.md) sind im Projekt eingerichtet.

## Einstieg auf dem Handy

1. Auf der Anmeldeseite „Zum ersten Mal hier?“ aufklappen. Kontoeinladung und Mannschaftslink sind getrennte Schritte. Für diese Prüfung ist kein Versand nötig.
2. Das leere Formular über die Eingabetaste abschicken. Es muss direkt am Formular erklären, welche Eingabe fehlt.
3. Bei leerer E-Mail-Adresse mit einem erfundenen Text im Passwortfeld das Augensymbol testen. Die App kurz in den Hintergrund schicken. Beim Zurückkehren muss der Text wieder verdeckt sein.
4. „Passwort vergessen?“ wählen und ohne Anforderung zurückkehren. Das Passwortfeld muss leer sein. Die E-Mail-Adresse bleibt erhalten.
5. Mit einem freigegebenen Testkonto unter „Mehr“ → „Hilfe zur Testphase“ den Abschnitt „Erste Schritte“ öffnen. Die Rolle muss zur aktuellen Mannschaft passen.

## Versand vor dem Gruppentest prüfen

- Auf der Anmeldeseite „Keine E-Mail erhalten?“ aufklappen. Die Hinweise erklären den Unterschied zwischen der ersten Einladung und dem Zurücksetzen des Passworts. Die Ansicht löst keinen Versand aus.
- Vor dem ersten Versand die Einstellungen in STORE-READINESS.md abarbeiten. Eine angenommene Anfrage in der App belegt noch keinen Eingang im Postfach.
- Nur nach ausdrücklicher Freigabe eine einzelne Einladung an eine neue Testadresse senden. Diese Adresse soll wie die späteren Tester außerhalb der Projektverwaltung stehen. Keinen Projektzugriff vergeben.
- Betreff und Sprache im Postfach prüfen. In der Originalmail „Einladung öffnen“ wählen, vor „Einladung bestätigen“ abbrechen, erneut öffnen und bestätigen. Adresse kontrollieren, Passwort festlegen und beim Testkonto anmelden.
- Den separaten Mannschaftslink erst nach erfolgreicher Anmeldung erstellen. „Einladungstext ansehen“ prüfen. „Einladungstext kopieren“ kopiert die gesamte Nachricht. „Link kopieren“ kopiert nur die Adresse. Nur privat an die vorgesehene Person weitergeben.
- Bei freigegebenem Testkonto einen Passwortlink anfordern und die Zustellung separat prüfen. Bei ausbleibender E-Mail keine Serienanfragen starten. Im Testprotokoll nur Zeitpunkt, Plattform, Mailtyp und Ergebnis festhalten.

## Sitzung und Kasse mit ausdrücklich freigegebenen Testkonten

1. Im selben Browser zwei Tabs mit demselben Testkonto öffnen. Im ersten Tab einen fiktiven Entwurf im Chat anlegen. Beim normalen Wechsel zwischen beiden Tabs muss der Entwurf erhalten bleiben.
2. Im zweiten Tab abmelden. Sobald die Abmeldung erkannt ist, müssen im ersten Tab der Chat, die Mannschaft und offene Dialoge verschwinden. Die Schaltfläche „Squad2Turf neu öffnen“ darf keine alten Einladungslinks übernehmen.
3. Nach einem Kontowechsel darf die alte Ansicht weder Nachrichten senden noch eine Stornierung auslösen. Eine getrennt geöffnete Passwortvergabe darf das bestehende Konto nicht ersetzen.
4. Die Stornierung nur mit isolierten Testdaten prüfen. Bei einer zwischenzeitlich geänderten Buchung die Kasse erneut öffnen und die Angaben vergleichen. Automatisierte Tests simulieren den Vorgang ohne eine echte Buchung.

## Gruppentest mit zwei Geräten vorbereiten

Für jede Zeile mit einer leeren Testumgebung oder ausdrücklich freigegebenen, fiktiven Testdaten arbeiten. Die Ergebnisse getrennt für Browser und installierte App festhalten. Die [Ergebnisse vom 29.12.2026](STORE-READINESS.md#sicherheitsprüfung-am-29122026) dokumentieren die bisherigen Live-Tests. Die Tabelle erfasst die noch ausstehende vollständige Gegenprobe je Plattform.

| Prüfung | iPhone mit Safari | Android mit Chrome |
| --- | --- | --- |
| Anmeldeseite, Beta-Check und Installation | offen | offen |
| Einladung öffnen und vor Bestätigung abbrechen | offen | offen |
| Dieselbe Einladung erneut öffnen und Passwort setzen | offen | offen |
| Mit Spieler-Testkonto anmelden und Mannschaftslink in die App einfügen | offen | offen |
| Zuordnung als Spieler prüfen, Kasse und Einladungen bleiben verborgen | offen | offen |
| Gegenprobe mit eigenem Co-Trainer- und Haupttrainer-Testkonto | offen | offen |
| Passwort zurücksetzen, ursprüngliches Konto im anderen Tab prüfen | offen | offen |

Bei einer falschen Kontoadresse, fremden Mannschaftsdaten oder einer unerwarteten Berechtigung den jeweiligen Test abbrechen. Nur Gerät, Version, Rolle und den betroffenen Schritt dokumentieren.

## Erster Durchlauf auf freigegebenen Geräten

Für diesen Durchlauf genügen bereits freigegebene Testkonten. Keine Nachricht versenden, kein neues Konto anlegen und keine Daten löschen. Falls nur ein Gerät zur Verfügung steht, die übrigen Punkte als offen markieren.

1. Die normale App-Adresse öffnen und die Versionsnummer prüfen. Auf dem iPhone „App installieren“ öffnen und der Anleitung folgen. Auf Android den Installationsdialog oder die Schritte für das Browsermenü verwenden. Eine Installation ist freiwillig.
2. Die App über das Symbol starten. Falls nötig erneut mit demselben Testkonto anmelden. Unter „Mehr“ → „Beta-Check“ Version, Startmodus und Erreichbarkeit prüfen. Nach einer ersten Installation bei Bedarf neu starten.
3. Wurde der Beitritt bereits im Browser bestätigt, bei leerer Mannschaftsliste „Mannschaften neu laden“ verwenden. Keine Ersatzmannschaft erstellen. Unter „Mehr“ → „Meine Rolle“ die Zuordnung prüfen.
4. Für die zweite Rolle ein separates Testkonto verwenden. Ein Spieler darf die Einladungs- und Kassenfunktionen nicht sehen. Zwischen zwei Testmannschaften wechseln und die angezeigten Inhalte vergleichen.
5. Bei Bedarf „Prüfbericht kopieren“ wählen. Der Bericht enthält technische Angaben ohne Kontodaten. Die Anzeige „Erlaubnis erteilt“ allein bestätigt keine Push-Zustellung.

## Weitere Tests mit ausdrücklich freigegebenen Testdaten

| Ablauf | Erwartetes Ergebnis |
| --- | --- |
| Version nach Aktualisierung | Oben steht V0.9.35 · B3.23. Bei einer älteren Ansicht unter „Mehr“ die App aktualisieren. |
| Haupttrainer und Co-Trainer | Unter den Mannschaftszahlen stehen vier Schnellzugriffe. Der Mannschaftsname im Formular stimmt mit der Auswahl überein. |
| Spieler | Keine Trainer-Schnellzugriffe. Der Spieler kann nur die für seine Mannschaft vorgesehenen Daten sehen. |
| Trainingsplan | Eigene Übungen und eine Übung aus der Bibliothek hinzufügen. Reihenfolge, Dauer, Speichern und erneutes Öffnen prüfen. Spieler können den Ablauf lesen. |
| Training ansetzen | Zuerst abbrechen. Es entsteht kein Termin. Dann einen zukünftigen Testtermin speichern. Der Ablauf ist als Kopie in den Notizen für die Mannschaft sichtbar. Spätere Planänderungen verändern den Termin nicht. |
| Kalender | Kommende und vergangene Termine nach Art filtern. Einen Testtermin kopieren, Uhrzeit prüfen und abbrechen. Die ursprünglichen Rückmeldungen bleiben unverändert. |
| Spiel | Kalendereinträge erlauben Rückmeldungen. Ein als Spieltag angelegtes Spiel erscheint unter „Spieltage“ und lässt sich um ein Ergebnis ergänzen. |
| Spielwerte | Bei einem Testspiel 0 zu 0 eintragen. Das Ergebnis zählt als Remis. Offene Ergebnisse zählen nicht. Über „Spielwerte“ einen Testspieler auswählen und seine Werte mit dem Profil vergleichen. |
| Aufstellung | „Aufstellen“ am Spieltag öffnen. Den Spieler mit Nummer 0 und einen Spieler aus der zweiten Hälfte des Kaders auswählen. Positionen tauschen, Formation wechseln und per Finger verschieben. Als neue Testaufstellung speichern und erneut öffnen. |
| Rollen | Spieler dürfen gespeicherte Aufstellungen und Statistiken lesen. Änderungen bleiben dem Trainerteam vorbehalten. |
| Rückmeldung | Vor Beginn eines Trainings oder Spiels als Spieler und Co-Trainer zu- und absagen oder „Offen“ auswählen. Beim Start auch im geöffneten Dialog nur noch Status und Frist-Hinweis sehen. Unter „Termine → Vergangen“, in „Rückmeldungen“ und über die Push-Mitteilung prüfen. Sonstige Termine bleiben unverändert. |
| Korrektur | Als Haupttrainer unter „Rückmeldungen im Kader“ eine verknüpfte Person auswählen. Änderung erst abbrechen, dann bestätigen. Zahlen und Status auf beiden Geräten nach erneutem Öffnen prüfen. Anwesenheit und Trainingsstatistik bleiben getrennt. |
| Kader | Einen erfundenen Testspieler mit Nummer 0 hinzufügen. Suche, Positionsfilter und Sortierung prüfen. Profil aufrufen und die erfassten Spielwerte mit „Mehr“ → „Spielwerte“ vergleichen. |
| Profil bearbeiten | Als Trainer abbrechen, erneut öffnen und eine Position ändern. Für Spieler bleiben die Schaltflächen zum Hinzufügen und Bearbeiten sowie das Archiv ausgeblendet. |
| Spielerarchiv | Nur das neu angelegte Testprofil archivieren und wieder aufnehmen. Anzahl auf der Startseite und vorherige Spielwerte prüfen. |
| Verbindungsabbruch | Bei einer fehlgeschlagenen Abfrage der Mannschaftsliste „Erneut versuchen“ antippen. Nach dem Wiederverbinden erscheint die Liste. Es wird keine Mannschaft angelegt. |
| Schnelle Wechsel | Bei langsamer Verbindung von der Anwesenheit oder der Kasse in eine andere Testmannschaft wechseln. Auch nach dem Laden bleibt nur die gewählte Mannschaft sichtbar. |
| Anwesenheit | Einen fiktiven Testspieler auswählen. Im Offline-Modus die Anwesenheit ändern. Die App muss den letzten bestätigten Wert anzeigen. Nach dem Wiederverbinden darf sie die Änderung nicht selbstständig senden. |
| Anwesenheit und Rückmeldung | Als Haupttrainer bei einem vergangenen Training mit Absage „Anwesend“ wählen. Neu öffnen und die Absage in beiden Konten prüfen. Auch „Verspätet“, „Abwesend“, „Entschuldigt“, „Verletzt“ und „Noch nicht erfasst“ testen. |
| Terminauswahl | Unter „Anwesenheit“ einen früheren Termin auswählen. Nach einem Wechsel zur Statistik und nach dem Neuladen bleibt er für dieses Konto und Team ausgewählt. Ohne gespeicherte Auswahl oder nach Löschung öffnet sich wieder der nächste verfügbare Termin. |
| Speichern | Auf die grüne Bestätigung mit Status, Datum, Uhrzeit und Titel achten. Bei langsamer Verbindung sofort zur Trainingsstatistik wechseln. Die Ansicht wartet auf die laufenden Speicherungen und zeigt danach den aktuellen Stand. Bei einem Fehler erscheint ein Hinweis. |
| Trainingsstatistik | Nur vergangene Trainings zählen. Mit je einem Eintrag pro Auswahl ergibt sich eine Teilnahme von 2 aus 5 (40 %). Spiele und fehlende Angaben beeinflussen die Quote nicht. |
| Abgleich | Nur nach Bestätigung werden fehlende Einträge aus Zu- und Absagen ergänzt. Bereits erfasste Anwesenheiten bleiben unverändert. |
| Mannschaftskasse | Nur bei einer bestehenden fiktiven Testbuchung „als bezahlt markieren“ antippen und abbrechen. Der Eintrag muss offen bleiben. Eine Stornierung ebenfalls vor der Bestätigung abbrechen. Nach einem Wechsel des Haupttrainers darf die alte Ansicht keine Zahlung oder Stornierung mehr auslösen. |
| Chat | Im Schnellzugriff „Mannschaft informieren“ öffnen und abbrechen. Im Chat darf kein Entwurf erscheinen. Eine ausdrücklich freigegebene Testnachricht muss beim Empfänger genau einmal ankommen. |
| Meine Rolle | Unter „Mehr“ → „Meine Rolle“ Mannschaft und Rolle prüfen. Zur zweiten Testmannschaft wechseln, dann „Rolle erneut prüfen“ antippen. Haupttrainer sehen die Einladungsfunktion. Spieler und Co-Trainer sehen weder diese Funktion noch die Kasse. |
| Einmaliger Link | Nur für ein ausdrücklich freigegebenes Testszenario einen neuen Mannschaftslink anlegen. Rolle und Ablauf prüfen. Den angezeigten Link vor dem Verlassen deaktivieren. Den Dialog zuerst abbrechen, danach bestätigen. Bei einem erneuten Aufruf darf der Link keinen Beitritt ermöglichen. |
| Bestehende Mitglieder | Ein weiterer Mannschaftslink ändert keine bestehende Rolle. Auch bei einem bestehenden Mitglied wird der Link durch Bestätigen verbraucht. Für einen Rollenwechsel keinen Einladungslink verwenden. |
| Mannschaftslink einfügen | In der installierten App „Mehr“ → „Mannschaft beitreten“ oder bei leerer Liste „Mannschaftslink einfügen“ wählen. Einen freigegebenen Link einfügen, die angezeigte Adresse prüfen und abbrechen. Der Link bleibt unbenutzt. |
| Neue deutsche Vorlagen | Erst nach Freigabe und Aktivierung testen. Eine Vorschau darf den Link nicht verbrauchen. Vor „Einladung bestätigen“ bzw. „Weiter zum neuen Passwort“ über „Zur Anmeldung“ abbrechen. Die E-Mail erneut öffnen und bestätigen. Erst jetzt erscheint die zum Link gehörende Adresse. |
| Einladungen | Unter einer bisher unbenutzten, zugelassenen Testadresse eine Kontoeinladung öffnen, Passwort setzen und anmelden. Den Mannschaftslink separat öffnen, zuerst abbrechen und erneut öffnen. Prüfen, ob die richtige E-Mail-Adresse erscheint. Erst nach ausdrücklicher Bestätigung darf die Mannschaft ausgewählt werden. Anschließend den abgelaufenen Link prüfen. |
| Passwort zurücksetzen | Nur am dafür vorgesehenen Testkonto den Rücksetzlink öffnen. Die angezeigte Adresse muss zu diesem Konto gehören, auch wenn ein anderes Konto angemeldet war. |
| Anleitung wechseln | Unter „App installieren“ auf dem iPhone „Android“ wählen. Die Chrome-Schritte erscheinen. Auf Android „iPhone & iPad“ wählen und die Safari-Schritte prüfen. Der Wechsel selbst startet keine Installation. In der installierten App unter „Mehr“ → „Installationshilfe“ wiederholen. |
| Installation abbrechen | Installationsdialog schließen. Die App bleibt im Browser nutzbar. Der nächste Start über ein App-Symbol öffnet keine alte Einladung. |
| Aktualisierung | „App aktualisieren“ wählen und abbrechen. Ein offener Chatentwurf bleibt erhalten. Erst nach dem Sichern wichtiger Eingaben neu laden. |
| Startbildschirm und Verbindung | Auf iOS und Android installieren, neu starten, kurz offline gehen, eine Eingabe ohne Speichern testen und die Verbindung wiederherstellen. |
| Lesestand | Beim ersten Laden gilt der bisherige Verlauf als gelesen. Spätere fremde Nachrichten zählen pro Konto, Browser und Mannschaft. Prüfe die Anzeige auf „Start“ und unter „Mehr“. Eigene Nachrichten erhöhen den Zähler nicht. |
| Entwürfe | Ohne Senden die Mannschaft wechseln. Der Text darf nur beim ursprünglichen Team wieder erscheinen. Beim Neuladen verschwindet der Entwurf. |
| Erinnerungen | Unter „Mehr“ → „Push & Erinnerungen“ Zeitfenster und Mitteilungstyp prüfen. Ein Hinweis in der geöffneten App führt zum passenden Termin. |
| Benachrichtigungen | Unter „Mehr“ und „Push & Erinnerungen“ ausschließlich mit freigegebenen Testgeräten An- und Abmeldung sowie die Zielansicht beim Antippen einer Nachricht oder eines Termins prüfen. |

## Vor Erweiterung des Testkreises

- Auf der Anmeldeseite „Beta-Check öffnen“ wählen. Nur „Einladungsmodus · Aktiv“ bestätigt eine gesperrte Selbstregistrierung. Bei „Nicht aktiv“ oder „Nicht geprüft“ vor weiteren Einladungen die Einstellungen kontrollieren. Zugelassene Rücksprungadressen separat prüfen.
- Mit getrennten Konten für Haupttrainer, Co-Trainer und Spieler sowie zwei Testmannschaften die Zugriffstrennung im Betrieb bestätigen.
- Die vier mehrsprachigen Vorlagen sind in Supabase hinterlegt. Die Zustellung an ein freigegebenes Testkonto bleibt separat zu prüfen.
- Anbieter, Datenschutzkontakt und die noch offenen Angaben im Entwurf von Datenschutz und Impressum klären. Die interne Testversion ist keine Freigabe für den öffentlichen Betrieb.
- Bei Fehlern Version, Gerät, Rolle und Schritte festhalten. Keine Passwörter, Codes, vollständigen Einladungslinks oder personenbezogenen Screenshots weitergeben.
