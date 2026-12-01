# Urlaubstool

Ein schlankes Urlaubstool als **Google Apps Script Web-App**. Die Daten liegen in
einem **Google Sheet** im Firmenkonto. Mitarbeiter melden sich mit **eigener
E-Mail und eigenem Passwort** an – **ohne Google-Konto**. Es gibt nur **ein**
Google-Konto (das der Firma), unter dem die App läuft.

- Kein Server, kein Hosting, keine Datenbank – alles läuft bei Google.
- Jeder Mitarbeiter sieht als Erstes seinen **Resturlaub** und seinen **Überstunden-Saldo**.
- Feiertage (NRW/RLP), **firmenfreie Tage** (Heiligabend, Silvester, Weiberfastnacht,
  Rosenmontag), Teilzeit-Arbeitstage, halbe Tage und Anträge über den Jahreswechsel
  rechnet das Tool selbst. Die Feiertagstabelle **erneuert sich automatisch** jedes Jahr.
- **Überstunden**: Mitarbeiter melden geleistete Stunden oder beantragen Abbau,
  die Verwaltung bestätigt – alles mit E-Mail-Benachrichtigung.
- Die Verwaltung genehmigt/lehnt Urlaubsanträge und Überstunden in der App ab und
  bekommt bei jedem neuen Vorgang eine E-Mail.
- Der Code liegt in Git und wird mit `clasp` zu Google geladen.

---

## Wie es funktioniert

| Rolle | Kann … |
|-------|--------|
| **Mitarbeiter** | anmelden, Rest­urlaub & Überstunden-Saldo sehen, Urlaub beantragen, Überstunden/Abbau melden, offene Vorgänge zurückziehen |
| **Verwaltung (admin)** | zusätzlich alle Urlaubsanträge und Überstunden-Meldungen genehmigen/bestätigen und Resturlaub & Überstunden des ganzen Teams sehen |

Anspruch, Übertrag und Mitarbeiter pflegst du direkt im Google Sheet. Startpasswörter
erzeugst du über das Menü **„Urlaubstool"** im Sheet; beim ersten Login legt der
Mitarbeiter sein eigenes Passwort fest.

---

## Einrichtung (ca. 20 Minuten)

Alles passiert im **Firmen-Google-Konto**.

### 1. Google Sheet anlegen
1. Mit dem Firmenkonto bei Google anmelden und ein neues **Google Sheet** erstellen
   (z. B. „Urlaub"). Dieses Sheet teilst du **mit niemandem** außer der Verwaltung –
   Urlaubsdaten sind Beschäftigtendaten.
2. Die Script-ID des gebundenen Projekts brauchst du gleich. Öffne im Sheet
   **Erweiterungen → Apps Script**. Das öffnet das Script-Projekt. Unter
   **Projekteinstellungen** findest du die **Script-ID**.

### 2. Code zu Google laden (clasp)
Auf deinem Rechner, einmalig:

```bash
npm install -g @google/clasp
clasp login            # einmal im Browser mit dem Firmenkonto anmelden
```

Dann im Projektordner:

```bash
cp .clasp.json.example .clasp.json
# scriptId in .clasp.json durch die ID aus Schritt 1 ersetzen
clasp push
```

> `clasp push` lädt alles aus `src/` hoch (`rootDir` in `.clasp.json` ist `src`), also
> das Manifest `src/appsscript.json` und die Code-/HTML-Dateien – mit flachen Namen
> (`index`, `Code`, …), wie Apps Script sie erwartet.

### 3. Tabs und Feiertage einrichten
1. Lade das Sheet neu. Es erscheint ein Menü **„Urlaubstool"**.
2. **„1. Tabs einrichten"** anklicken → legt die Tabs `Mitarbeiter`, `Anträge`,
   `Feiertage`, `Überstunden`, `Saldo` an (mit einer Beispiel-Admin-Zeile).
3. **„2. Feiertage & freie Tage befüllen"** → trägt die gesetzlichen Feiertage **und**
   die firmenfreien Tage (Heiligabend, Silvester, Weiberfastnacht, Rosenmontag) für
   dieses und nächstes Jahr ein.
4. **„3. Automatische Jahres-Erneuerung aktivieren"** → richtet einen Zeit-Trigger ein,
   der die freien Tage künftig jedes Jahr von selbst ergänzt (einmal bestätigen).

### 4. Mitarbeiter pflegen
Im Tab **`Mitarbeiter`** je eine Zeile pro Person:

| Spalte | Bedeutung | Beispiel |
|--------|-----------|----------|
| Email | Login-Name | `anna@firma.de` |
| Name | Anzeigename | `Anna Beispiel` |
| Standort | Geschäftsname: `Hoffnungsohr` (= NRW) oder `Eifelohr` (= RLP) | `Hoffnungsohr` |
| Rolle | `admin` oder `mitarbeiter` | `mitarbeiter` |
| Urlaubsanspruch | Tage pro Jahr | `30` |
| Übertrag | Resttage aus Vorjahr | `5` |
| Arbeitstage | Arbeitstage (Teilzeit möglich) | `Mo,Di,Mi,Do,Fr` |
| Aktiv | `ja` / `nein` | `ja` |
| PasswortHash / Salt / PasswortWechseln | **vom Tool gesetzt – nicht von Hand ausfüllen** | |

Mindestens **eine** Person braucht die Rolle `admin` (bekommt die Antrags-E-Mails).

### 5. Startpasswörter erzeugen
Für jede Mitarbeiterzeile:
1. Die Zeile im Tab `Mitarbeiter` markieren.
2. Menü **„Urlaubstool" → „Startpasswort für markierte Zeile erzeugen"**.
3. Das angezeigte Passwort **sicher** an die Person weitergeben. Beim ersten Login
   muss sie ein eigenes Passwort festlegen.

### 6. Web-App veröffentlichen
Im Apps-Script-Editor: **Bereitstellen → Neue Bereitstellung → Typ: Web-App**.
- **Ausführen als:** *Ich* (das Firmenkonto)
- **Zugriff:** *Jeder* (die App prüft selbst E-Mail + Passwort)

Die angezeigte Web-App-URL ist der Link für die Mitarbeiter.

---

## Automatisches Deployen (optional)

Die GitHub Action in `.github/workflows/deploy.yml` pusht bei jedem Push auf `main`
automatisch zu Google. Dafür zwei **Repository-Secrets** anlegen:

- `CLASP_RC` – der Inhalt deiner lokalen `~/.clasprc.json` (nach `clasp login`).
- `SCRIPT_ID` – die Script-ID aus Schritt 1.

Die Action führt vorher die Tests aus und pusht nur, wenn sie grün sind.

---

## Berechnung des Resturlaubs

```
Resturlaub = Urlaubsanspruch + Übertrag − genehmigte Tage − Betriebsschließung (2)
```

Offene (beantragte) Tage werden separat ausgewiesen; „verfügbar" zieht sie zusätzlich ab.

- Nur **Arbeitstage** laut Spalte `Arbeitstage` zählen (Teilzeit wird berücksichtigt).
- **Feiertage & freie Tage** aus dem Tab `Feiertage` reduzieren die Tage (Faktor `1` =
  ganzer, `0,5` = halber Tag). Der Faktor darf als `0,5` **oder** `0.5` eingetragen werden.
  NRW und RLP haben denselben gesetzlichen Satz.
- **Firmenfreie Tage**: Heiligabend, Silvester, Weiberfastnacht und Rosenmontag sind
  ganztags frei (Faktor 1). Dafür werden pro Mitarbeiter und Jahr **pauschal 2 Urlaubstage**
  abgezogen (Zeile „Betriebsschließung"; änderbar über `COMPANY_CLOSURE_DEDUCTION` in `Constants.js`).
- **Halbe Tage** am Anfang/Ende eines Antrags sind möglich.
- Anträge über den **Jahreswechsel** werden pro Kalenderjahr aufgeteilt.
- **Standort**: Im Mitarbeiter-Tab wird der Geschäftsname eingetragen –
  `Hoffnungsohr` (= NRW) oder `Eifelohr` (= RLP). Intern bestimmt das Bundesland
  die Feiertage (Mapping in `Constants.js`, `STANDORT_TO_BUNDESLAND`).
- **Nur eine Person je Standort gleichzeitig im Urlaub**: Beim Antrag prüft das Tool,
  ob ein Kollege desselben Standorts im Zeitraum bereits einen offenen oder
  genehmigten Urlaub hat. Falls ja, wird der Antrag abgelehnt. Mitarbeiter
  verschiedener Standorte blockieren sich nicht.

### Überstunden

- Mitarbeiter melden **geleistete Stunden** (`+`) oder beantragen **Abbau** (`−`).
  Beides muss die Verwaltung bestätigen; erst dann zählt es in den Saldo.
- **Saldo = Summe bestätigter Stunden − bestätigter Abbau.** Er wird dem Mitarbeiter
  angezeigt und steht im Saldo-Tab (Spalte `ÜberstundenSaldo`).
- Alle Vorgänge stehen im Tab `Überstunden` und lösen eine E-Mail an die Verwaltung aus.

---

## Tests

Die gesamte Server-Logik ist ohne Google testbar (ein In-Memory-Nachbau der
Google-Dienste):

```bash
npm test     # node test/run.js  – aktuell 76 Prüfungen
```

Die Oberfläche lokal ansehen (Demodaten, echter Client-Code, Mock-Server):

```bash
npm run preview   # erzeugt preview.html, dann im Browser öffnen
```

Demo-Logins der Vorschau: `anna@firma.de` / `start123` und `chef@firma.de` / `chef1234`.

---

## Datenschutz

Urlaubsdaten sind Beschäftigtendaten.

- Das Sheet **nur** mit der Verwaltung teilen.
- Ist das Firmenkonto ein **Google-Workspace**-Konto, dort die Datenverarbeitungs­-
  vereinbarung (AVV) mit Google abschließen. Mit einem normalen `@gmail.com`-Konto
  gibt es keinen AVV – für den Echtbetrieb ist **Workspace** nötig.
- Bei Krankmeldungen o. Ä. nur Zeiträume speichern, **niemals Gründe oder Diagnosen**.

---

## Projektstruktur

```
src/
  appsscript.json        Apps-Script-Manifest (Scopes, Web-App-Zugriff)
  Constants.js           Tab-/Spaltennamen, Status, Sicherheitsparameter
  Data.js                Lesen/Schreiben der Sheet-Tabs
  Auth.js                Passwort-Hashing, Sitzungen, Login
  Holidays.js            Feiertage NRW/RLP + firmenfreie Tage, Oster-Berechnung
  Vacation.js            Tageszählung, Saldo, Überschneidungen
  Overtime.js            Überstunden: Meldungen, Abbau, Saldo
  Email.js               Benachrichtigungen an Verwaltung/Mitarbeiter
  Setup.js               Menü im Sheet: Tabs, Feiertage, Startpasswörter, Saldo, Jahres-Trigger
  Code.js                Web-App-Einstieg (doGet) und API (google.script.run)
  index.html             Oberfläche (Templates)
  styles.html            CSS
  javascript.html        Client-Logik
test/
  mocks.js               Nachbau der Google-Dienste
  run.js                 Testlauf
scripts/
  build-preview.js       baut die lokale Vorschau
```
