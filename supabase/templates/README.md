# Squad2Turf-Mails auf Deutsch, Englisch und Türkisch

Supabase verwendet für jede Mail einen Betreff und einen HTML-Inhalt. Beide Dateien gehören zusammen. Sie lesen ausschließlich das Sprachkürzel `coachbase_language` aus den Kontoeinstellungen. Für `en` erscheinen englische Texte, für `tr` türkische. Bei `de`, fehlenden und unbekannten Angaben ist die Mail deutsch.

| Vorlage im Dashboard | Betreff | Nachricht |
| --- | --- | --- |
| Invite user | [Betreff](invite.subject.txt) | [Einladung](invite.html) |
| Reset password | [Betreff](recovery.subject.txt) | [Neues Passwort wählen](recovery.html) |
| Confirm signup | [Betreff](confirmation.subject.txt) | [E-Mail-Adresse bestätigen](confirmation.html) |
| Password changed | [Betreff](password_changed_notification.subject.txt) | [Hinweis nach Passwortänderung](password_changed_notification.html) |

## Wann steht die Sprache fest?

- Bei der Anmeldung übernimmt Squad2Turf die im Konto gespeicherte Sprache. Eine bewusste Auswahl auf der Anmeldeseite hat Vorrang. Bereits gespeicherte lokale Einstellungen für Englisch und Türkisch übernimmt die App bei fehlendem Kontowert. Sie speichert einen Sprachwechsel im angemeldeten Konto und auf dem Gerät.
- Vor der ersten Einladung oder Registrierungsbestätigung kann die App noch keine Auswahl aus einem angemeldeten Konto lesen. Die Testleitung kann beim Anlegen die gewünschte Sprache in den Benutzermetadaten mitgeben, etwa `{"coachbase_language":"tr"}`. Ohne diese Angabe gilt Deutsch.
- „Passwort vergessen?“ verwendet die bereits im Konto gespeicherte Sprache. Die Sprachwahl auf einem abgemeldeten Gerät allein ändert kein fremdes Konto. Beim Festlegen eines neuen Passworts übernimmt die App eine neue Auswahl für das bestätigte Konto.
- Der Mannschaftslink ist von der Kontoeinladung unabhängig. Eine Sprachwahl vergibt keine Rechte.

## Einrichtung im bestehenden Projekt

1. Die [Voraussetzungen für eigene Vorlagen](https://supabase.com/docs/guides/auth/auth-email-templates) und den [Versand an externe Tester](https://supabase.com/docs/guides/auth/auth-smtp) prüfen. Ein GitHub-Update aktiviert keine E-Mails. Ohne freigegebenen Versand keine Tarifänderung und keinen neuen Dienst einrichten.
2. In Supabase unter **Authentication → Email Templates** zuerst die bisherigen Betreffzeilen, HTML-Inhalte und Einstellungen sichern. Dann für jeden bereits genutzten Mailtyp den Rohtext aus beiden Dateien übernehmen. Für die Benachrichtigung nach Passwortänderung den separaten Schalter prüfen. Die Registrierung bleibt in der geschlossenen Beta wie bisher konfiguriert.
3. Bei Einladungen und Passwortlinks muss die App unter `https://cihangirsevinc-cloud.github.io/CoachBase/` erreichbar sein. Bei einem Domainwechsel beide Vorlagen prüfen. Die App entfernt den einmaligen Code aus der Adresszeile und verwendet ihn erst nach Bestätigung. Link-Tracking ausgeschaltet lassen. Die Registrierungsbestätigung verwendet den Supabase-Bestätigungslink. Keine echten Codes in die Vorlagen eintragen.
4. Erst mit ausdrücklich freigegebenen Testkonten die Zustellung, Sprache und Rückkehr zur App nach [BETA-TEST.md](../../BETA-TEST.md) prüfen. Bei Fehlern die vorherigen Einstellungen wiederherstellen.

## Test ohne Versand

`node --test tests/*.cjs` prüft im Projektverzeichnis den Aufbau der Mails und die Passwortabläufe. Mit installiertem Go prüft derselbe Befehl auch das gerenderte HTML und die Betreffzeilen mit fiktiven Konten. Dieser Schritt läuft in GitHub Actions für beide Zeitzonen.
