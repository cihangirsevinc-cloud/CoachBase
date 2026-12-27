# Deutsche E-Mails für CoachBase

Die Dateien sind Vorlagen. Ein GitHub-Commit ändert den Versand in Supabase nicht. Die Passwortmaske in B3.2 funktioniert auch mit den Standardlinks.

| Supabase-Vorlage | Betreff | Inhalt |
| --- | --- | --- |
| Invite user | Deine Einladung zu CoachBase | [invite.html](invite.html) |
| Reset password | Dein CoachBase-Passwort zurücksetzen | [recovery.html](recovery.html) |

Falls der bestehende Versand das Bearbeiten erlaubt, können Betreff und HTML unter **Authentication → Email Templates** übernommen werden. Vorher die bisherigen Vorlagen sichern. Den Platzhalter `{{ .ConfirmationURL }}` unverändert lassen. Kein Upgrade und keinen neuen Dienst einrichten. [Beschränkungen von Supabase](https://supabase.com/docs/guides/auth/auth-email-templates)

## Test nach Bereitstellung

1. Die hinterlegte Site URL muss auf die CoachBase-App zeigen. Das Rücksprungziel für „Passwort vergessen?“ muss erlaubt sein.
2. Nur ein eigens freigegebenes Testkonto verwenden. Nach dem Öffnen einer Kontoeinladung muss „Willkommen bei CoachBase“ mit der erwarteten E-Mail-Adresse erscheinen. Ein Mannschaftslink allein darf diese Maske nicht öffnen.
3. Mit einem zu kurzen Passwort und zwei verschiedenen Eingaben prüfen, dass die App die Eingabe ablehnt. Nach erfolgreicher Vergabe muss die Anmeldung mit der vorbelegten E-Mail-Adresse möglich sein.
4. Den Ablauf für „Passwort vergessen?“ und einen verbrauchten Link prüfen. Ein abgelaufener Link darf kein bereits angemeldetes Konto zur Passwortänderung heranziehen.

Für die lokale Prüfung ohne Versand und Datenbankzugriff im Projektverzeichnis mit Node.js 22 oder neuer `node --test tests/password-links.cjs` ausführen.
