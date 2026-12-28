# CoachBase · Stand der geschlossenen Beta

V0.9.34 · B3.22 · 28.12.2026

Die Web-App ist für den internen Test mit erfundenen Mannschaften vorgesehen. Die Veröffentlichung einer neuen Web-Version erweitert den Testkreis nicht.

## Was bereits geprüft ist

| Bereich | Nachweis | Noch offen |
| --- | --- | --- |
| Installation | Manifest, Startadresse, App-Symbole und Installation mit simulierten Browserereignissen | Auf iPhone und Android installieren und über das Symbol starten |
| Einstieg | Anmeldeformular, Passwortvergabe, getrennter Mannschaftslink, Rollenanzeige und Mannschaftswechsel mit simulierten Konten | E-Mail-Zustellung, Rücksprung in die App und die drei Rollen mit getrennten Testkonten |
| Betrieb | Testfälle zu Netzverlust, veralteten Ansichten, doppelten Eingaben und Abbruch | Wechsel zwischen Browser, installierter App und Hintergrund auf echten Geräten |
| Benachrichtigungen | Statusanzeige, Einwilligungsablauf und Zielansichten mit simulierten Eingaben | Zustellung, Zeitpunkt und doppelte Zustellungen auf freigegebenen Geräten |
| Kontoverwaltung | Export, Übertragung und Löschvorschau sind in der App vorhanden | Mit isolierten Testdaten prüfen. Keine bestehenden Konten oder Mannschaften löschen |

## Prüfung B3.22

Am 28.12.2026 waren im Dashboard die öffentliche Registrierung und anonyme Anmeldung gesperrt. Der eigene SMTP-Versand war eingeschaltet und die GitHub-Pages-Adresse als Site URL eingetragen. Vor externen Einladungen den Eingang der Nachrichten und die Rückkehr in die App prüfen. Die Freigabe der weiteren Workers-Adresse bei der nächsten Überprüfung der verwendeten Domains abgleichen.

Die Feedbacktabelle ist in Supabase angelegt. Die Regeln erlauben angemeldeten Konten mit aktiver Sitzung nur das Einfügen und Lesen ihrer eigenen Meldungen. Die App übermittelt keine Mannschaft, keine Chatdaten und keine Gerätekennung als Zusatzfelder. Die Konto-ID macht die Rückmeldung zuordenbar. Aufbewahrungsfrist und Zugriff der Testleitung vor externen Einladungen festlegen. [Prüfablauf](BETA-TEST.md)

## Versandfreigabe

Die Anmeldeprüfung in der App bestätigt weder SMTP-Konfiguration noch Zustellung. Die folgenden Einstellungen gehören ausschließlich in das Projekt-Dashboard.

1. Unter Authentication → Email → SMTP prüfen, welcher Versand eingerichtet ist. Der Standardversand ist für externe Tester ungeeignet. Für eigene Vorlagen im neuen Free-Projekt ist ein eigener SMTP-Anbieter erforderlich.
2. Einen vorhandenen, freigegebenen Versand mit bestätigter Absenderadresse verwenden. Vorher Versandgrenzen, verfügbare Empfänger und mögliche Kosten prüfen. Keine Zugangsdaten im Repository oder in der Web-App ablegen.
3. Unter URL Configuration die App-Adresse mit abschließendem Schrägstrich und den Rücksprung für das Zurücksetzen prüfen. Unter Email Templates die Vorlagen und Betreffzeilen einzeln vergleichen.
4. Vor der Erweiterung des Testkreises den Eingang beider Nachrichten im freigegebenen Testpostfach und die Rückkehr in die App getrennt bestätigen. Passwörter, Einmalcodes und vollständige Links aus den Ergebnissen heraushalten.

[Versandbedingungen](https://supabase.com/docs/guides/auth/auth-smtp) · [Vorlagen im kostenlosen Tarif](https://supabase.com/changelog/46599-changes-to-email-template-customisation-on-free-tier)

## E-Mail-Vorlagen für die Testleitung

Die vier mehrsprachigen Vorlagen sind im Anmeldedienst hinterlegt. Spätere Änderungen im Repository aktualisieren sie dort nicht automatisch. Vor einer Umstellung den bisherigen Betreff und Inhalt gesichert aufbewahren und Absender, Versandfreigabe und erlaubte Rücksprungadressen kontrollieren.

[Vorlagen und Einrichtungsanleitung](supabase/templates/README.md) für Kontoeinladungen, Passwortlinks, Registrierungsbestätigungen und Sicherheitsmeldungen nach einer Passwortänderung. Die App verwendet für das Zurücksetzen weiterhin `?recovery=1` und unterstützt bestehende Links mit Sitzung im URL-Fragment.

Nach Freigabe mit getrennten Testkonten den Ablauf in BETA-TEST.md prüfen. Falls die Bestätigungsseite nicht erscheint oder eine falsche Adresse angezeigt wird, keine weiteren Einladungen versenden. Die vorherigen Vorlagen wiederherstellen, bis die Ursache geklärt ist.

## Serverprüfung vom 28.12.2026

Die erneute Prüfung nach Einbau der Feedbacktabelle bestätigt aktive Zeilenrechte auf allen 21 Tabellen im Schema `public`. Die Rolle `anon` hat dort keine Tabellenrechte. Die Feedbacktabelle ist in keiner Realtime-Publikation. Die drei öffentlichen Funktionen mit erhöhten Rechten sind für die Rollen `anon` und `authenticated` nicht ausführbar. Bei der zusätzlichen Kontrolle wurden die Regeln für Mannschaften, Rollen, Kasse, Einladungen, Nachrichten und Feedback geprüft. Das ersetzt keine vollständige Prüfung aller Anwendungswege.

- [Passwortschutz](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection) – Ein Sicherheitshinweis bleibt offen. Die App prüft neue Passwörter vor dem Speichern. Der zusätzliche serverseitige Schutz gegen bekannte kompromittierte Passwörter ist im aktuellen Free-Tarif nicht aktiv. Der Tarif blieb unverändert.
- Der Supabase-Bericht zeigt keine kritischen Meldungen. Zwei Gruppen von Leistungshinweisen betreffen wiederholte Sitzungsabfragen (5 Befunde) und überlappende Zugriffsregeln (8 Befunde). Vor einer Optimierung die Wirkung für jede Rolle in einer isolierten Umgebung prüfen. Die bestehende Rechtevergabe der Mannschaftstabellen wurde nicht geändert.
- Auf echten Geräten bleiben Installation, Anmeldung, Einladungs- und Passwortlinks, Push-Empfang, Kontowechsel und der Durchlauf mit getrennten Testkonten offen. Der Testlauf hat keine realen Meldungen oder E-Mails versendet.

## Sitzungswechsel

Die App blendet die alte Ansicht bei erkannter Abmeldung oder geändertem Konto aus. Dabei werden auch lokale Chatentwürfe und Dialoge entfernt. Ein erneuter Start verwendet die normale App-Adresse. Die simulierten Prüfungen ersetzen weder die Rechtekontrolle auf dem Server noch den Praxistest mit mehreren Geräten.

## Vor einer Erweiterung des Testkreises

- Im angemeldeten Projekt die Registrierungseinstellungen, zulässigen Rücksprungadressen und den E-Mail-Versand prüfen. Ein ausgeblendeter Knopf ist kein Nachweis für die serverseitige Konfiguration.
- Offene Hinweise der Serverprüfung bewerten und die Rechte mit getrennten Konten im Betrieb bestätigen.
- Verantwortliche, Kontakt und offene Punkte im Entwurf für Datenschutz und Impressum klären.
- Den Praxistest aus BETA-TEST.md dokumentieren. Für Fehlermeldungen nur den Gerätebericht und die Schritte zum Nachstellen verwenden. Keine Links mit Zugangscodes, Namen oder Passwörter aufnehmen.

## Spätere Store-Veröffentlichung

Eine Store-Einreichung ist nicht erfolgt. Dafür sind unter anderem Paketformat, signierte Builds, Plattformtests, Barrierefreiheit, Store-Angaben und Freigaben zu klären. Es gibt keine Freigabe für kostenpflichtige Dienste oder Entwicklerkonten.
