# CoachBase · Stand der geschlossenen Beta

V0.9.24 · B3.17 · 28.12.2026

Die Web-App ist für den internen Test mit erfundenen Mannschaften vorgesehen. Die Veröffentlichung einer neuen Web-Version erweitert den Testkreis nicht.

## Was bereits geprüft ist

| Bereich | Nachweis | Noch offen |
| --- | --- | --- |
| Installation | Manifest, Startadresse, App-Symbole und Installation mit simulierten Browserereignissen | Auf iPhone und Android installieren und über das Symbol starten |
| Einstieg | Anmeldeformular, Passwortvergabe, getrennter Mannschaftslink, Rollenanzeige und Mannschaftswechsel mit simulierten Konten | E-Mail-Zustellung, Rücksprung in die App und die drei Rollen mit getrennten Testkonten |
| Betrieb | Testfälle zu Netzverlust, veralteten Ansichten, doppelten Eingaben und Abbruch | Wechsel zwischen Browser, installierter App und Hintergrund auf echten Geräten |
| Benachrichtigungen | Statusanzeige, Einwilligungsablauf und Zielansichten mit simulierten Eingaben | Zustellung, Zeitpunkt und doppelte Zustellungen auf freigegebenen Geräten |
| Kontoverwaltung | Export, Übertragung und Löschvorschau sind in der App vorhanden | Mit isolierten Testdaten prüfen. Keine bestehenden Konten oder Mannschaften löschen |

## E-Mail-Vorlagen für die Testleitung

Die HTML-Dateien sind vorbereitet. Die Veröffentlichung der App aktiviert sie nicht beim Anmeldedienst. Vor einer Umstellung den bisherigen Betreff und Inhalt gesichert aufbewahren und Absender, Versandfreigabe und erlaubte Rücksprungadressen kontrollieren.

| Vorlage in Supabase | Betreff | Inhalt im Projekt |
| --- | --- | --- |
| Invite user | Deine Einladung zu CoachBase | `supabase/templates/invite.html` |
| Reset password | Dein CoachBase-Passwort zurücksetzen | `supabase/templates/recovery.html` |

Beide Vorlagen sind für `https://cihangirsevinc-cloud.github.io/CoachBase/` ab B3.16 bestimmt. Vor einem Domainwechsel beide Links aktualisieren. Die bisherige Passwortanforderung verwendet zusätzlich `?recovery=1`. Beim Einrichten keine echten Codes in Vorlagen einsetzen. Die Platzhalter unverändert lassen und Link-Tracking vermeiden. Prüfen, ob der Maildienst den Teil nach dem Doppelkreuz erhält. Für bereits versandte Links bleibt der bisherige Rücksprung mit Sitzung im URL-Fragment unterstützt.

Nach Freigabe mit getrennten Testkonten den Ablauf in BETA-TEST.md prüfen. Falls die Bestätigungsseite nicht erscheint oder eine falsche Adresse angezeigt wird, keine weiteren Einladungen versenden. Die vorherigen Vorlagen wiederherstellen, bis die Ursache geklärt ist.

## Serverprüfung vom 28.12.2026

Der Anmeldedienst meldete eine gesperrte Selbstregistrierung. Die drei folgenden Hinweise bleiben offen. Die Prüfung hat keine Servereinstellung geändert.

- [Passwortschutz](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection) – Die App prüft neue Passwörter vor dem Speichern. Der zusätzliche Dienst auf dem Server ist deaktiviert. Keine Tarifänderung vornehmen.
- [Berechtigungen der Stornofunktion](https://supabase.com/docs/guides/database/database-linter?lint=0029_authenticated_security_definer_function_executable) – Die Stornierung ist für angemeldete Nutzer aufrufbar. Die Serverfunktion prüft zusätzlich Sitzung und Mannschaftsrechte. Die App prüft die Inhaberrolle direkt vor dem Absenden einer Zahlung oder Stornierung erneut. Den Rollenwechsel mit isolierten Testkonten prüfen, bevor die Beta erweitert wird.
- [Datenbankerweiterung](https://supabase.com/docs/guides/database/database-linter?lint=0014_extension_in_public) – Die installierte Erweiterung unterstützt kein direktes Verschieben. Abhängigkeiten und Benachrichtigungen vor einer möglichen Umstellung in einer getrennten Testumgebung prüfen.

## Vor einer Erweiterung des Testkreises

- Im angemeldeten Projekt die Registrierungseinstellungen, zulässigen Rücksprungadressen und den E-Mail-Versand prüfen. Ein ausgeblendeter Knopf ist kein Nachweis für die serverseitige Konfiguration.
- Offene Hinweise der Serverprüfung bewerten und die Rechte mit getrennten Konten im Betrieb bestätigen.
- Verantwortliche, Kontakt und offene Punkte im Entwurf für Datenschutz und Impressum klären.
- Den Praxistest aus BETA-TEST.md dokumentieren. Für Fehlermeldungen nur den Gerätebericht und die Schritte zum Nachstellen verwenden. Keine Links mit Zugangscodes, Namen oder Passwörter aufnehmen.

## Spätere Store-Veröffentlichung

Eine Store-Einreichung ist nicht erfolgt. Dafür sind unter anderem Paketformat, signierte Builds, Plattformtests, Barrierefreiheit, Store-Angaben und Freigaben zu klären. Es gibt keine Freigabe für kostenpflichtige Dienste oder Entwicklerkonten.
