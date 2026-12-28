# CoachBase · Stand der geschlossenen Beta

V0.9.22 · B3.15 · 28.12.2026

Die Web-App ist für den internen Test mit erfundenen Mannschaften vorgesehen. Die Veröffentlichung einer neuen Web-Version erweitert den Testkreis nicht.

## Was bereits geprüft ist

| Bereich | Nachweis | Noch offen |
| --- | --- | --- |
| Installation | Manifest, Startadresse, App-Symbole und Installation mit simulierten Browserereignissen | Auf iPhone und Android installieren und über das Symbol starten |
| Einstieg | Passwortvergabe, getrennter Mannschaftslink, Rollenanzeige und Mannschaftswechsel mit simulierten Konten | E-Mail-Zustellung, Rücksprung in die App und die drei Rollen mit getrennten Testkonten |
| Betrieb | Testfälle zu Netzverlust, veralteten Ansichten, doppelten Eingaben und Abbruch | Wechsel zwischen Browser, installierter App und Hintergrund auf echten Geräten |
| Benachrichtigungen | Statusanzeige, Einwilligungsablauf und Zielansichten mit simulierten Eingaben | Zustellung, Zeitpunkt und doppelte Zustellungen auf freigegebenen Geräten |
| Kontoverwaltung | Export, Übertragung und Löschvorschau sind in der App vorhanden | Mit isolierten Testdaten prüfen. Keine bestehenden Konten oder Mannschaften löschen |

## Vor einer Erweiterung des Testkreises

- Im angemeldeten Projekt die Registrierungseinstellungen, zulässigen Rücksprungadressen und den E-Mail-Versand prüfen. Ein ausgeblendeter Knopf ist kein Nachweis für die serverseitige Konfiguration.
- Offene Hinweise der Serverprüfung bewerten und die Rechte mit getrennten Konten im Betrieb bestätigen.
- Verantwortliche, Kontakt und offene Punkte im Entwurf für Datenschutz und Impressum klären.
- Den Praxistest aus BETA-TEST.md dokumentieren. Für Fehlermeldungen nur den Gerätebericht und die Schritte zum Nachstellen verwenden. Keine Links mit Zugangscodes, Namen oder Passwörter aufnehmen.

## Spätere Store-Veröffentlichung

Eine Store-Einreichung ist nicht erfolgt. Dafür sind unter anderem Paketformat, signierte Builds, Plattformtests, Barrierefreiheit, Store-Angaben und Freigaben zu klären. Es gibt keine Freigabe für kostenpflichtige Dienste oder Entwicklerkonten.
