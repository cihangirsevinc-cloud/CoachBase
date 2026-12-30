# Übersetzung in Squad2Turf

Die Sprache im Kopfbereich bestimmt die Anzeige. Der Teamchat und die Nachrichtenvorschau übersetzen auch bereits gespeicherte Beiträge. Mit „Original anzeigen“ und „Übersetzung anzeigen“ lässt sich im Chat zwischen beiden Fassungen wechseln. Beim Bearbeiten öffnet sich der gesendete Text. Ein Sprachwechsel sendet keine Nachrichten und überschreibt weder Mannschaftsdaten noch Entwürfe.

## Ablauf und Grenzen

- Häufige Formulierungen, Standardtermine und Spielerpositionen haben fest hinterlegte Übersetzungen. Die App übersetzt weitere Texte wie Terminnotizen, Übungen und Trainingspläne auf dem Gerät. Namen von Personen, Vereinen und Gegnern sowie Ortsfelder bleiben erhalten.
- Bei Freitext schätzt die App die Ausgangssprache anhand von Wörtern und Buchstabenfolgen in Deutsch, Englisch und Türkisch. Sehr kurze Nachrichten, Dialekte und gemischte Sprachen können falsch erkannt werden. Für Deutsch und Türkisch dient Englisch als Zwischensprache. Bitte bei wichtigen Absprachen das Original prüfen.
- Die App lädt nur die benötigten Sprachpakete. Für Deutsch zu Türkisch sind das beim ersten Mal rund 35 MB einschließlich Übersetzungssoftware. Für eine weitere Richtung können zusätzliche Downloads erforderlich sein. Wenn möglich speichert der Browser diese Dateien für weitere Aufrufe. Bei fehlender Verbindung oder zu wenig Speicher bleibt der Originaltext lesbar.
- Der Browser lädt ausschließlich statische Übersetzungsdateien mit fest vorgegebenen Adressen und Prüfsummen. Die angeforderten Sprachpaare und die üblichen Verbindungsdaten können für die Anbieter erkennbar sein. Nachrichten, Zugangsdaten und Mannschaftskennungen werden nicht an die Dateianbieter übermittelt. Übersetzungen liegen nur im Arbeitsspeicher und werden beim Mannschafts- oder Kontowechsel verworfen.

## Ressourcen

- [Bergamot Translator 0.4.9](https://www.npmjs.com/package/@browsermt/bergamot-translator/v/0.4.9) von BrowserMT, [Quellcode](https://github.com/browsermt/bergamot-translator), MPL 2.0. Unveränderte Laufzeitdateien über jsDelivr.
- [Firefox Translations von Mozilla](https://github.com/mozilla/firefox-translations-models/tree/e7957fc407441a5e3e35bbcbf9d60d9b35764618/models/tiny), Modelle für DE ↔ EN und EN ↔ TR. Die komprimierten Dateien stammen aus dem [Bergamot-Spiegel von TiberiuCristianLeon](https://huggingface.co/TiberiuCristianLeon/Bergamot/tree/9b2061272da4df2639fc5a8f360f5192bc1b9af1/tiny) auf Hugging Face, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Die Prüfsummen entsprechen den Originaldateien im Mozilla-Repository.

## Tests

Die Offline-Tests laufen mit `node --test tests/*.cjs`. Die Browserprüfung in `tests/browser/translation.spec.cjs` verwendet fiktive Nachrichten und eine simulierte Anmeldung. Sie lädt die echten Sprachpakete und prüft alle sechs Übersetzungsrichtungen. Die übrigen Browsertests arbeiten ohne externe Dienste.
