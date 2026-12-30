# Squad2Turf · Stand der geschlossenen Beta

V0.9.35 · B3.23 · 28.12.2026

Die Web-App ist für den internen Test mit erfundenen Mannschaften vorgesehen. Die Veröffentlichung einer neuen Web-Version erweitert den Testkreis nicht.

## Was bereits geprüft ist

| Bereich | Nachweis | Noch offen |
| --- | --- | --- |
| Installation | Manifest, Startadresse, App-Symbole und Installation mit simulierten Browserereignissen | Auf iPhone und Android installieren und über das Symbol starten |
| Einstieg | Anmeldeformular, Passwortvergabe, getrennter Mannschaftslink, Rollenanzeige und Mannschaftswechsel mit simulierten Konten | E-Mail-Zustellung, Rücksprung in die App und die drei Rollen mit getrennten Testkonten |
| Betrieb | Testfälle zu Netzverlust, veralteten Ansichten, doppelten Eingaben und Abbruch | Wechsel zwischen Browser, installierter App und Hintergrund auf echten Geräten |
| Benachrichtigungen | Statusanzeige, Einwilligungsablauf und Zielansichten mit simulierten Eingaben | Zustellung, Zeitpunkt und doppelte Zustellungen auf freigegebenen Geräten |
| Kontoverwaltung | Export, Übertragung und Löschvorschau sind in der App vorhanden | Mit isolierten Testdaten prüfen. Keine bestehenden Konten oder Mannschaften löschen |

## Datenschutz vor externen Einladungen

Die Hinweisseite ist in Deutsch, Englisch und Türkisch als Entwurf veröffentlicht. Vor dem externen Test Betreiber, Anschrift, Kontakt, Rechtsform, Registerangaben soweit zutreffend, zuständige Aufsicht und Datenschutzkontakt ergänzen. Die Testleitung klärt den Betreiberstandort, die Herkunft der E-Mail-Adressen, Rollenverteilung, Vertragsgrundlagen, Rechtsgrundlagen einschließlich Interessenabwägung und die Behandlung von Gerätezugriffen. Rechtliche Prüfung auf die tatsächlichen Länder und Zielgruppen abstimmen. Die Sprachauswahl allein legt kein Land fest.

Geprüft wurden die Supabase-Projektregion EU West (Irland) und der konfigurierte Versand über Google (Gmail SMTP). Anbieterbedingungen, Auftragsverarbeitung, Unterauftragnehmer, Drittlandtransfers und Garantien für das konkrete Konto sind noch zu prüfen. Die Region der Datenbank ist kein Nachweis für den Verarbeitungsort aller Dienste. Keine private Absenderadresse oder Zugangsdaten in die Website übernehmen.

Grundlagen zur Prüfung sind [Art. 5, 6, 12 bis 22, 28 und 44 ff. DSGVO](https://eur-lex.europa.eu/eli/reg/2016/679/oj), gegebenenfalls [§ 5 DDG](https://www.gesetze-im-internet.de/ddg/__5.html) und [§ 25 TDDDG](https://www.gesetze-im-internet.de/tdddg/__25.html). Technische Hinweise finden sich bei [GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages) und [Supabase](https://supabase.com/docs/guides/platform/regions).

## Löschplan für die Beta

Ziel ist die Löschung der Beta-Testdaten spätestens 30 Kalendertage nach dem festgelegten Ende. Zuständig ist die Testleitung. Das Datum ist offen. In `rechtliches.html` das Feld `data-beta-end` am body erst bei festgelegtem Ende als JJJJ-MM-TT eintragen. Die Seite berechnet das Fristende in allen drei Sprachen. Sie führt keine Löschungen aus.

1. Vor Beginn die Testkonten, Testmannschaften und Dateien getrennt von Altdaten inventarisieren. Kennungen nur in einem geschützten internen Verzeichnis aufbewahren. Speicherfristen für Mail, Protokolle und Backups mit den Anbietern klären. Bei unklarer Herkunft keine automatisierte Zuordnung vornehmen.
2. Zum Ende neue Einladungen einstellen, Teilnehmer über Export und Löschung informieren, Testzugänge und aktive Geräte prüfen. Die Frist in der Terminplanung der Testleitung erfassen.
3. Vor Ablauf anhand des Verzeichnisses jede Zuordnung prüfen. Freigegebene Testdateien, Einladungen und Testmannschaften mit zugehörigen Chats, Spielerprofilen, Terminen, Plänen und Kassenbuchungen über die vorgesehenen Verwaltungswege entfernen. Kontolöschung allein lässt möglicherweise identifizierbare Inhalte zurück. Keine regulären Mannschaften oder bestehenden Konten mitlöschen.
4. Zugehörige Testkonten, Sitzungen, Push-Zuordnungen und Feedback prüfen. Die Kontolöschung entfernt Feedback per Fremdschlüssel. Verbleibende Geräte- und Exportkopien bei den Testern gesondert ansprechen. Für gesicherte Kopien Ablauf und Vorgehen bei Wiederherstellung dokumentieren.
5. Bis zum Fristende das Ergebnis anhand der Bestandsliste kontrollieren. Nur Datum, Umfang, Ergebnis und offene Ausnahmen dokumentieren. Eine bloße Deaktivierung oder Aufhebung der Verknüpfung ist kein Löschbeleg.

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

## Sicherheitsprüfung am 29.12.2026

**Empfehlung für die interne Beta** – Nur eingeladene Erwachsene mit erfundenen Mannschaftsdaten. Vor externen Einladungen die Platzhalter in Datenschutz und Impressum ersetzen, die Hinweise fachlich prüfen und den Wiederherstellungsablauf mit einer freigegebenen Testadresse auf dem Endgerät bestätigen.

### Kontoverknüpfung im Kader

Die [Datenbankänderung](supabase/migrations/20261229065842_coachbase_protect_player_account_links.sql) ist aktiv. Im normalen App-Betrieb darf nur der Haupttrainer Konten seiner Mannschaft zuordnen, neu zuordnen oder trennen. Das Ziel muss ein Spieler derselben Mannschaft sein. Co-Trainer können normale Profildaten bearbeiten. Sie dürfen verknüpfte Profile nicht löschen. Die bisherigen Zugriffsregeln gelten weiter.

Die [isolierten Tests](tests/player-links.sql) führen die tatsächliche Migration in PostgreSQL mit fiktiven Konten aus. Sie prüfen auch abgelaufene Sitzungen, Mannschaftsgrenzen, die Trennung nach einer Kontolöschung und das Entfernen einer Testmannschaft. Im laufenden Projekt wurden die aktive Regel, ihr Code und der Bestand der Verknüpfungen geprüft. Dort wurden für diese Prüfung keine Profile gelöscht oder probeweise umgehängt.

### Ergebnisse und Grenzen

- [Automatischer Prüflauf](https://github.com/cihangirsevinc-cloud/CoachBase/actions/runs/52468656074) mit 98 Prüfungen je Browser in Chrome, Firefox und WebKit sowie 206 App-Tests je Zeitzone in Berlin und Istanbul. Die Browsertests verwenden simulierte Konten und Nachrichten.
- In der veröffentlichten App ist der Einladungsmodus aktiv. Die Selbstregistrierung und anonyme Anmeldungen sind gesperrt. E-Mail-Bestätigung und mindestens zwölf Zeichen für Passwörter sind eingestellt. Die zwei freigegebenen Rücksprungadressen sind konkrete HTTPS-Adressen ohne Platzhalter.
- Alle 21 Tabellen im Schema `public` verwenden Zeilenzugriffsregeln. Die Rolle `anon` hat dort keine Tabellen- oder Spaltenrechte. Die drei internen Push-Tabellen ohne Freigaberichtlinie bleiben für App-Konten gesperrt. [Hinweis zu Tabellen ohne Richtlinie](https://supabase.com/docs/guides/database/database-linter?lint=0008_rls_enabled_no_policy)
- Die Supabase-Prüfung für Sicherheit, Leistung und Zustand war vollständig und meldete keine kritischen Befunde. Eine Warnung betrifft den [serverseitigen Schutz vor kompromittierten Passwörtern](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection). Im Free-Tarif bleibt die separate Prüfung der App aktiv.
- Leistungsoptimierung bleibt offen bei [wiederholten Sitzungsprüfungen](https://supabase.com/docs/guides/database/database-linter?lint=0003_auth_rls_initplan), [überlappenden Richtlinien](https://supabase.com/docs/guides/database/database-linter?lint=0006_multiple_permissive_policies) und [Fremdschlüsselindizes](https://supabase.com/docs/guides/database/database-linter?lint=0001_unindexed_foreign_keys). Für diese Hinweise wurden die Berechtigungen nicht erweitert.
- Im vorherigen Gerätetest wurden Einladung und Anmeldung, der Mannschaftswechsel, Rückmeldungen, automatischer Push-Empfang sowie der Entzug der vorübergehenden Co-Trainerrolle bestätigt. Der Co-Trainer-Test nutzte ein Spieler-Testkonto in der zweiten Mannschaft. Ein eigenes drittes Konto und ein vollständiger Durchlauf auf allen Zielgeräten bleiben offen.

## Serverprüfung vom 28.12.2026 (historisch)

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
