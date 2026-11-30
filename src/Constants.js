/**
 * Zentrale Konstanten für das Urlaubstool.
 * Diese Datei enthält keine Logik, damit sie in Tests gefahrlos geladen werden kann.
 */

// Tab-Namen im Google Sheet
var SHEET_EMPLOYEES = 'Mitarbeiter';
var SHEET_REQUESTS  = 'Anträge';
var SHEET_HOLIDAYS  = 'Feiertage';
var SHEET_BALANCE   = 'Saldo';

// Spaltenüberschriften (werden beim Setup geschrieben, sind frei lesbar im Sheet)
var EMP_HEADERS = [
  'Email', 'Name', 'Standort', 'Rolle',
  'Urlaubsanspruch', 'Übertrag', 'Arbeitstage', 'Aktiv',
  'PasswortHash', 'Salt', 'PasswortWechseln'
];

var REQ_HEADERS = [
  'ID', 'Email', 'Von', 'Bis',
  'HalberStart', 'HalberEnde', 'Tage',
  'Status', 'Genehmiger', 'Erstellt', 'Entschieden', 'Notiz'
];

var HOL_HEADERS = ['Datum', 'Name', 'Standort', 'Faktor'];

var BAL_HEADERS = [
  'Email', 'Name', 'Jahr', 'Anspruch', 'Übertrag',
  'Genehmigt', 'Offen', 'Resturlaub'
];

// Status-Werte für Anträge
var STATUS_PENDING   = 'offen';
var STATUS_APPROVED  = 'genehmigt';
var STATUS_REJECTED  = 'abgelehnt';
var STATUS_CANCELLED = 'storniert';

// Rollen
var ROLE_ADMIN = 'admin';
var ROLE_USER  = 'mitarbeiter';

// Standorte
var STANDORT_ALL = 'ALL';
var STANDORTE = ['NRW', 'RLP'];

// Wochentage (0 = Sonntag ... 6 = Samstag) -> Kürzel
var WEEKDAY_KEYS = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
var DEFAULT_WORKDAYS = 'Mo,Di,Mi,Do,Fr';

// Sicherheit
var PW_ITERATIONS = 20000;          // Iterationen für das Passwort-Hashing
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
