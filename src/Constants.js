/**
 * Zentrale Konstanten für das Urlaubstool.
 * Diese Datei enthält keine Logik, damit sie in Tests gefahrlos geladen werden kann.
 */

// Tab-Namen im Google Sheet
var SHEET_EMPLOYEES = 'Mitarbeiter';
var SHEET_REQUESTS  = 'Anträge';
var SHEET_HOLIDAYS  = 'Feiertage';
var SHEET_OVERTIME  = 'Überstunden';
var SHEET_BALANCE   = 'Saldo';

// Spaltenüberschriften (werden beim Setup geschrieben, sind frei lesbar im Sheet)
var EMP_HEADERS = [
  'Email', 'Name', 'Standort', 'Rolle',
  'Urlaubsanspruch', 'Übertrag', 'Arbeitstage', 'Aktiv',
  'PasswortHash', 'Salt', 'PasswortWechseln'
];

var REQ_HEADERS = [
  'ID', 'Email', 'Name', 'Standort', 'Von', 'Bis',
  'HalberStart', 'HalberEnde', 'Tage',
  'Status', 'Genehmiger', 'Erstellt', 'Entschieden', 'Notiz'
];

var HOL_HEADERS = ['Datum', 'Name', 'Standort', 'Faktor'];

// Überstunden: je Zeile eine Meldung. Art 'plus' = geleistet, 'minus' = Abbau.
var OT_HEADERS = [
  'ID', 'Email', 'Datum', 'Stunden', 'Art',
  'Status', 'Bestätiger', 'Erstellt', 'Entschieden', 'Notiz'
];

var BAL_HEADERS = [
  'Email', 'Name', 'Jahr', 'Anspruch', 'Übertrag',
  'Genehmigt', 'Offen', 'Betriebsschließung', 'Resturlaub', 'ÜberstundenSaldo'
];

// Status-Werte für Anträge und Überstunden-Meldungen
var STATUS_PENDING   = 'offen';
var STATUS_APPROVED  = 'genehmigt';
var STATUS_REJECTED  = 'abgelehnt';
var STATUS_CANCELLED = 'storniert';
var STATUS_CONFIRMED = 'bestätigt';   // für bestätigte Überstunden

// Überstunden-Arten
var OT_ART_PLUS  = 'plus';   // geleistete Überstunden
var OT_ART_MINUS = 'minus';  // Abbau (Freizeitausgleich)

// Rollen
var ROLE_ADMIN = 'admin';
var ROLE_USER  = 'mitarbeiter';

// Standorte: gepflegt wird der Geschäftsname, intern aufs Bundesland gemappt
// (nur das Bundesland steuert die Feiertage).
var STANDORT_ALL = 'ALL';
var STANDORTE = ['NRW', 'RLP'];
var STANDORT_TO_BUNDESLAND = {
  'hoffnungsohr': 'NRW',
  'eifelohr': 'RLP'
};

// Wochentage (0 = Sonntag ... 6 = Samstag) -> Kürzel
var WEEKDAY_KEYS = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
var DEFAULT_WORKDAYS = 'Mo,Di,Mi,Do,Fr';

// Betriebsschließung: an den firmenfreien Tagen (Heiligabend, Silvester,
// Weiberfastnacht, Rosenmontag) sind alle frei, dafür werden pro Mitarbeiter
// und Jahr pauschal so viele Urlaubstage abgezogen:
var COMPANY_CLOSURE_DEDUCTION = 2;

// E-Mail-Absender. MAIL_FROM wirkt nur, wenn die Adresse im Sendekonto als
// verifizierter "Senden als"-Alias hinterlegt ist; sonst Standardabsender.
var MAIL_FROM = 'office@aku1.de';
var MAIL_NAME = 'Urlaubstool';

// Sicherheit
var PW_ITERATIONS = 2500;           // Iterationen für neue Passwort-Hashes (Tempo vs. Schutz)
var PW_LEGACY_ITERATIONS = 20000;   // Annahme für alte, nicht markierte Hashes (Kompatibilität)
var SESSION_TTL_SECONDS = 8 * 3600; // Gültigkeit einer Sitzung: 8 Stunden
var SESSION_PREFIX = 'sess_';
var MIN_PASSWORD_LENGTH = 8;

// Für Node-Tests exportierbar machen, in Apps Script wirkungslos.
if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    SHEET_EMPLOYEES: SHEET_EMPLOYEES, SHEET_REQUESTS: SHEET_REQUESTS,
    SHEET_HOLIDAYS: SHEET_HOLIDAYS, SHEET_BALANCE: SHEET_BALANCE
  };
}
