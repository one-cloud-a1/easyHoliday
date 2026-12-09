/**
 * Lokaler Testlauf ohne Google. Lädt die Server-Dateien in einen VM-Kontext
 * mit nachgebauten Apps-Script-Diensten und prüft die Logik.
 *
 *   node test/run.js
 */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { makeEnv } = require('./mocks');

// Reihenfolge wie beim Apps-Script-Laden (Abhängigkeiten zuerst).
const FILES = [
  'Constants.js', 'Holidays.js', 'Data.js', 'Auth.js',
  'Vacation.js', 'Overtime.js', 'Email.js', 'Setup.js', 'Code.js'
];

function loadContext() {
  const env = makeEnv();
  const ctx = vm.createContext(env);
  const srcDir = path.join(__dirname, '..', 'src');
  for (const file of FILES) {
    const code = fs.readFileSync(path.join(srcDir, file), 'utf8');
    vm.runInContext(code, ctx, { filename: file });
  }
  return ctx;
}

// --- Mini-Testframework ---------------------------------------------------
let passed = 0, failed = 0;
const failures = [];
function check(name, cond) {
  if (cond) { passed++; }
  else { failed++; failures.push(name); console.log('  ✗ ' + name); }
}
function near(a, b) { return Math.abs(a - b) < 1e-6; }
function throws(fn) { try { fn(); return false; } catch (e) { return true; } }

// Legt einen Mitarbeiter mit gesetztem Passwort an.
function addEmployee(ctx, o) {
  const salt = ctx.randomSalt_();
  const hash = ctx.storedHash_(o.password || 'start123', salt);
  ctx.appendRow_(ctx.SHEET_EMPLOYEES, ctx.EMP_HEADERS, {
    Email: o.email, Name: o.name, Standort: o.standort || 'NRW', Rolle: o.rolle || 'mitarbeiter',
    Urlaubsanspruch: o.anspruch != null ? o.anspruch : 30, 'Übertrag': o.uebertrag != null ? o.uebertrag : 0,
    Arbeitstage: o.arbeitstage || 'Mo,Di,Mi,Do,Fr', Aktiv: 'ja',
    PasswortHash: hash, Salt: salt, PasswortWechseln: o.mustChange ? 'ja' : 'nein'
  });
}

function emp(ctx, overrides) {
  return Object.assign({ Standort: 'NRW', Arbeitstage: 'Mo,Di,Mi,Do,Fr', Urlaubsanspruch: 30, 'Übertrag': 0, Email: 'x@firma.de', Name: 'X' }, overrides || {});
}

// =========================================================================
console.log('Urlaubstool – Tests\n');

// --- Feiertage ---
(function () {
  const ctx = loadContext();
  const easter = ctx.easterSunday_(2025);
  check('Ostersonntag 2025 = 20.04.', ctx.isoDate_(easter) === '2025-04-20');
  check('Ostersonntag 2026 = 05.04.', ctx.isoDate_(ctx.easterSunday_(2026)) === '2026-04-05');
  const hol2026 = ctx.computeGermanHolidays_(2026);
  const names = hol2026.map(h => h.Name);
  check('11 gesetzliche Feiertage NRW/RLP', hol2026.length === 11);
  check('enthält Karfreitag', names.indexOf('Karfreitag') >= 0);
  check('enthält Fronleichnam', names.indexOf('Fronleichnam') >= 0);
  check('enthält Allerheiligen', names.indexOf('Allerheiligen') >= 0);
  const fron = hol2026.find(h => h.Name === 'Fronleichnam');
  check('Fronleichnam 2026 = 04.06.', fron.Datum === '2026-06-04');
})();

// --- Datums-Normalisierung ---
(function () {
  const ctx = loadContext();
  check('dd.mm.yyyy -> iso', ctx.normalizeDateValue_('01.05.2026') === '2026-05-01');
  check('iso bleibt iso', ctx.normalizeDateValue_('2026-12-24') === '2026-12-24');
  check('Date-Objekt -> iso', ctx.normalizeDateValue_(new Date(2026, 0, 2)) === '2026-01-02');
  check('leer -> null', ctx.normalizeDateValue_('') === null);
})();

// --- Arbeitstage / Tageszählung ---
(function () {
  const ctx = loadContext();
  const idx = ctx.buildHolidayIndex_(ctx.computeGermanHolidays_(2026));
  const e = emp(ctx);
  // Mo 15.06.2026 – Fr 19.06.2026 = 5 Arbeitstage, keine Feiertage
  check('volle Woche = 5 Tage', near(ctx.computeRequestDays_(e, '2026-06-15', '2026-06-19', false, false, idx).total, 5));
  // Christi Himmelfahrt 2026 = Do 14.05. muss die Woche 11.–15.05. auf 4 reduzieren
  check('Himmelfahrt reduziert Woche auf 4', near(ctx.computeRequestDays_(e, '2026-05-11', '2026-05-15', false, false, idx).total, 4));
  // inkl. Wochenende Fr–Mo: Fr,Mo = 2
  check('Wochenende zählt nicht', near(ctx.computeRequestDays_(e, '2026-05-15', '2026-05-18', false, false, idx).total, 2));
  // Woche mit Feiertag: 01.05.2026 (Fr, Tag der Arbeit) im Zeitraum Mi 29.04 – Fr 01.05 -> Mi,Do zählen, Fr Feiertag
  check('Feiertag reduziert', near(ctx.computeRequestDays_(e, '2026-04-29', '2026-05-01', false, false, idx).total, 2));
  // halber Start
  check('halber Starttag', near(ctx.computeRequestDays_(e, '2026-06-15', '2026-06-19', true, false, idx).total, 4.5));
  check('halber Start und Ende', near(ctx.computeRequestDays_(e, '2026-06-15', '2026-06-19', true, true, idx).total, 4));
  // Teilzeit Mo,Mi,Fr
  const pt = emp(ctx, { Arbeitstage: 'Mo,Mi,Fr' });
  check('Teilzeit Mo/Mi/Fr = 3', near(ctx.computeRequestDays_(pt, '2026-05-11', '2026-05-15', false, false, idx).total, 3));
  // Jahreswechsel: 28.12.2026(Mo)–01.01.2027(Fr). 25/26 Fr/Sa Weihnachten vorher; hier Mo28,Di29,Mi30,Do31 2026 + Fr01.01.2027 Feiertag
  const idx2 = ctx.buildHolidayIndex_(ctx.computeGermanHolidays_(2026).concat(ctx.computeGermanHolidays_(2027)));
  const split = ctx.computeRequestDays_(e, '2026-12-28', '2027-01-01', false, false, idx2);
  check('Jahreswechsel: 2026-Anteil = 4', near(split.byYear[2026], 4));
  check('Jahreswechsel: 2027 Neujahr frei = 0', !split.byYear[2027]);
})();

// --- Saldo ---
(function () {
  const ctx = loadContext();
  const idx = ctx.buildHolidayIndex_(ctx.computeGermanHolidays_(2026));
  const e = emp(ctx, { Email: 'a@firma.de', Urlaubsanspruch: 30, 'Übertrag': 5 });
  const requests = [
    { Email: 'a@firma.de', Von: '2026-06-15', Bis: '2026-06-19', HalberStart: 'nein', HalberEnde: 'nein', Status: 'genehmigt' },
    { Email: 'a@firma.de', Von: '2026-06-08', Bis: '2026-06-09', HalberStart: 'nein', HalberEnde: 'nein', Status: 'offen' }
  ];
  const b = ctx.computeBalance_(e, 2026, requests, idx);
  check('genehmigt = 5', near(b.genehmigt, 5));
  check('offen = 2', near(b.offen, 2));
  check('Betriebsschließung = 2', near(b.betriebsschliessung, 2));
  check('resturlaub = 30+5-5-2 = 28', near(b.resturlaub, 28));
  check('verfügbar = 28-2 offen = 26', near(b.verfuegbar, 26));
})();

// --- Freie Tage (Firma) & Faktor ---
(function () {
  const ctx = loadContext();
  const free = ctx.computeCompanyFreeDays_(2026);
  const map = {};
  free.forEach(f => { map[f.Name] = f.Datum; });
  check('Heiligabend 24.12.', map['Heiligabend'] === '2026-12-24');
  check('Silvester 31.12.', map['Silvester'] === '2026-12-31');
  check('Rosenmontag 2026 = 16.02.', map['Rosenmontag'] === '2026-02-16');
  check('Weiberfastnacht 2026 = 12.02.', map['Weiberfastnacht'] === '2026-02-12');
  check('alle freien Tage 2026 = 15', ctx.computeAllFreeDays_(2026).length === 15);

  check('Faktor "0,5" -> 0.5', near(ctx.parseFactor_('0,5'), 0.5));
  check('Faktor "0.5" -> 0.5', near(ctx.parseFactor_('0.5'), 0.5));
  check('Faktor 0.5 (Zahl) -> 0.5', near(ctx.parseFactor_(0.5), 0.5));
  check('Faktor leer -> 1', near(ctx.parseFactor_(''), 1));
  check('Faktor Unsinn -> 1', near(ctx.parseFactor_('abc'), 1));

  // Rosenmontag als freier Tag reduziert einen Urlaubszeitraum
  const e = emp(ctx);
  const idx = ctx.buildHolidayIndex_(ctx.computeAllFreeDays_(2026));
  // Fr 13.02 – Di 17.02.2026: Fr, Mo(16.=Rosenmontag frei), Di -> Fr+Di = 2
  check('Rosenmontag wird nicht als Urlaub gezählt', near(ctx.computeRequestDays_(e, '2026-02-13', '2026-02-17', false, false, idx).total, 2));
})();

// --- Überschneidung ---
(function () {
  const ctx = loadContext();
  const existing = [
    { ID: 'r1', Email: 'a@firma.de', Von: '2026-05-11', Bis: '2026-05-15', Status: 'genehmigt' },
    { ID: 'r2', Email: 'a@firma.de', Von: '2026-07-01', Bis: '2026-07-03', Status: 'abgelehnt' }
  ];
  check('Überschneidung erkannt', ctx.hasOverlap_('a@firma.de', '2026-05-14', '2026-05-20', existing));
  check('keine Überschneidung', !ctx.hasOverlap_('a@firma.de', '2026-06-01', '2026-06-02', existing));
  check('abgelehnte ignoriert', !ctx.hasOverlap_('a@firma.de', '2026-07-02', '2026-07-02', existing));
  check('anderer Mitarbeiter ignoriert', !ctx.hasOverlap_('b@firma.de', '2026-05-14', '2026-05-20', existing));
})();

// --- Auth: Hashing & Login ---
(function () {
  const ctx = loadContext();
  const salt = ctx.randomSalt_();
  const h1 = ctx.hashPassword_('geheim123', salt);
  const h2 = ctx.hashPassword_('geheim123', salt);
  check('Hash deterministisch', h1 === h2);
  // Neues Format: storedHash_ trägt die Rundenzahl als Präfix
  const stored = ctx.storedHash_('geheim123', salt);
  check('storedHash_ hat Rundenzahl-Präfix', /^\d+\$/.test(stored));
  check('verifyPassword gegen neues Format', ctx.verifyPassword_('geheim123', salt, stored));
  check('verifyPassword falsch (neues Format)', !ctx.verifyPassword_('falsch', salt, stored));
  // Alter, nicht markierter Hash (20000 Runden) muss weiter erkannt werden
  const legacy = ctx.hashPassword_('altpass99', salt, 20000);
  check('alter Hash ohne Präfix verifiziert', ctx.verifyPassword_('altpass99', salt, legacy));
  check('alter Hash falsches Passwort', !ctx.verifyPassword_('xxx', salt, legacy));

  ctx.setupSheets();
  addEmployee(ctx, { email: 'anna@firma.de', name: 'Anna', password: 'start123' });
  check('falsches Passwort wirft', throws(() => ctx.apiLogin('anna@firma.de', 'nope')));
  const res = ctx.apiLogin('anna@firma.de', 'start123');
  check('Login liefert Token', !!res.token && res.token.length > 10);
  check('requireAuth findet Mitarbeiter', ctx.requireAuth_(res.token).Email.toLowerCase() === 'anna@firma.de');
  check('Token case-insensitive E-Mail', ctx.apiLogin('ANNA@firma.de', 'start123').token.length > 10);

  // Passwort ändern
  ctx.apiSetPassword(res.token, 'start123', 'neuesPasswort9');
  check('altes Passwort nach Wechsel ungültig', throws(() => ctx.apiLogin('anna@firma.de', 'start123')));
  check('neues Passwort gültig', ctx.apiLogin('anna@firma.de', 'neuesPasswort9').token.length > 10);
  check('zu kurzes Passwort wirft', throws(() => ctx.apiSetPassword(res.token, 'neuesPasswort9', 'kurz')));
})();

// --- API-Ablauf: Antrag, Genehmigung, Abbruch ---
(function () {
  const ctx = loadContext();
  ctx.setupSheets();
  ctx.seedHolidays_(2026);
  addEmployee(ctx, { email: 'chef@firma.de', name: 'Chef', rolle: 'admin', password: 'chefpass1' });
  addEmployee(ctx, { email: 'ben@firma.de', name: 'Ben', anspruch: 28, password: 'benpass12' });

  const ben = ctx.apiLogin('ben@firma.de', 'benpass12');
  const sub = ctx.apiSubmitRequest(ben.token, '2026-05-11', '2026-05-13', false, false, 'Kurzurlaub');
  check('Antrag angelegt, 3 Tage', near(sub.tage, 3));
  check('Admin per Mail benachrichtigt', ctx.__sentMails.some(m => /chef@firma.de/.test(m.to) && /Antrag/i.test(m.subject)));

  const dash = ctx.apiGetDashboard(ben.token);
  check('Dashboard zeigt 1 Antrag', dash.requests.length === 1);
  check('offen reduziert verfügbar', near(dash.balance.verfuegbar, 28 - 2 - 3));
  check('resturlaub = Anspruch - Betriebsschließung', near(dash.balance.resturlaub, 28 - 2));

  const chef = ctx.apiLogin('chef@firma.de', 'chefpass1');
  check('Nicht-Admin darf nicht entscheiden', throws(() => ctx.apiDecideRequest(ben.token, sub.id, true, '')));
  const overview = ctx.apiAdminOverview(chef.token);
  check('Admin sieht offenen Antrag', overview.pending.length === 1 && overview.pending[0].name === 'Ben');

  ctx.apiDecideRequest(chef.token, sub.id, true, '');
  const after = ctx.apiGetDashboard(ben.token);
  check('nach Genehmigung resturlaub = 28-3-2 = 23', near(after.balance.resturlaub, 23));
  check('Mitarbeiter über Genehmigung informiert', ctx.__sentMails.some(m => /ben@firma.de/.test(m.to) && /genehmigt/i.test(m.subject)));
  check('bereits entschiedenen Antrag erneut entscheiden wirft', throws(() => ctx.apiDecideRequest(chef.token, sub.id, false, '')));

  // Zweiter Antrag + Abbruch
  const sub2 = ctx.apiSubmitRequest(ben.token, '2026-06-08', '2026-06-09', false, false, '');
  check('Überschneidung wird abgelehnt', throws(() => ctx.apiSubmitRequest(ben.token, '2026-06-09', '2026-06-10', false, false, '')));
  ctx.apiCancelRequest(ben.token, sub2.id);
  const after2 = ctx.apiGetDashboard(ben.token);
  check('nach Abbruch keine offenen Tage', near(after2.balance.offen, 0));
})();

// --- Überstunden ---
(function () {
  const ctx = loadContext();
  ctx.setupSheets();
  addEmployee(ctx, { email: 'chef@firma.de', name: 'Chef', rolle: 'admin', password: 'chefpass1' });
  addEmployee(ctx, { email: 'ben@firma.de', name: 'Ben', password: 'benpass12' });
  const ben = ctx.apiLogin('ben@firma.de', 'benpass12');
  const chef = ctx.apiLogin('chef@firma.de', 'chefpass1');

  // Geleistete Überstunden melden
  const r1 = ctx.apiReportOvertime(ben.token, '2026-03-02', 3, 'plus', 'Projektabgabe');
  check('Überstunden-Meldung angelegt', !!r1.id);
  check('Admin über Überstunden benachrichtigt', ctx.__sentMails.some(m => /chef@firma.de/.test(m.to) && /Überstunden/i.test(m.subject)));

  let dash = ctx.apiGetDashboard(ben.token);
  check('Saldo noch 0 (unbestätigt)', near(dash.overtime.saldo, 0));
  check('offene Plus-Stunden = 3', near(dash.overtime.offenPlus, 3));

  check('ungültige Stundenzahl wirft', throws(() => ctx.apiReportOvertime(ben.token, '2026-03-03', 0, 'plus', '')));
  check('Nicht-Admin darf nicht bestätigen', throws(() => ctx.apiDecideOvertime(ben.token, r1.id, true, '')));

  // Admin bestätigt
  const ov = ctx.apiAdminOverview(chef.token);
  check('Admin sieht offene Überstunden', ov.overtimePending.length === 1 && ov.overtimePending[0].name === 'Ben');
  ctx.apiDecideOvertime(chef.token, r1.id, true, '');
  dash = ctx.apiGetDashboard(ben.token);
  check('Saldo nach Bestätigung = 3', near(dash.overtime.saldo, 3));
  check('Mitarbeiter über Bestätigung informiert', ctx.__sentMails.some(m => /ben@firma.de/.test(m.to) && /bestätigt/i.test(m.subject)));

  // Abbau beantragen und bestätigen
  const r2 = ctx.apiReportOvertime(ben.token, '2026-03-10', 1.5, 'minus', 'früher Feierabend');
  ctx.apiDecideOvertime(chef.token, r2.id, true, '');
  dash = ctx.apiGetDashboard(ben.token);
  check('Saldo nach Abbau = 1,5', near(dash.overtime.saldo, 1.5));

  // Abbau zurückziehen (neuer, offener)
  const r3 = ctx.apiReportOvertime(ben.token, '2026-03-12', 2, 'minus', '');
  ctx.apiCancelOvertime(ben.token, r3.id);
  dash = ctx.apiGetDashboard(ben.token);
  check('zurückgezogener Abbau zählt nicht', near(dash.overtime.offenMinus, 0));
  check('Saldo unverändert nach Rückzug = 1,5', near(dash.overtime.saldo, 1.5));

  // Abgelehnte Meldung zählt nicht
  const r4 = ctx.apiReportOvertime(ben.token, '2026-03-15', 4, 'plus', '');
  ctx.apiDecideOvertime(chef.token, r4.id, false, 'nicht genehmigt');
  dash = ctx.apiGetDashboard(ben.token);
  check('abgelehnte Überstunden zählen nicht', near(dash.overtime.saldo, 1.5));

  // Jahres-Trigger aktivieren (idempotent)
  ctx.enableYearlyTrigger();
  ctx.enableYearlyTrigger();
  const triggers = ctx.ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'annualSeed_');
  check('genau ein Jahres-Trigger', triggers.length === 1);
})();

// --- Standort-Mapping & Kollegen-Sperre (Einheit) ---
(function () {
  const ctx = loadContext();
  check('Eifelohr -> RLP', ctx.bundeslandFor_('Eifelohr') === 'RLP');
  check('Hoffnungsohr -> NRW', ctx.bundeslandFor_('Hoffnungsohr') === 'NRW');
  check('NRW bleibt NRW', ctx.bundeslandFor_('NRW') === 'NRW');
  check('Standort case-insensitiv', ctx.bundeslandFor_('eifelohr') === 'RLP');

  const employees = [
    { Email: 'a@firma.de', Standort: 'Hoffnungsohr' },
    { Email: 'b@firma.de', Standort: 'Hoffnungsohr' },
    { Email: 'c@firma.de', Standort: 'Eifelohr' }
  ];
  const requests = [
    { ID: 'r1', Email: 'b@firma.de', Von: '2026-06-15', Bis: '2026-06-19', Status: 'genehmigt' },
    { ID: 'r2', Email: 'c@firma.de', Von: '2026-06-15', Bis: '2026-06-19', Status: 'genehmigt' },
    { ID: 'r3', Email: 'b@firma.de', Von: '2026-07-01', Bis: '2026-07-03', Status: 'abgelehnt' }
  ];
  const a = employees[0];
  check('Kollege gleicher Standort überlappt -> gesperrt',
    ctx.hasColleagueOverlap_(a, '2026-06-17', '2026-06-18', requests, employees));
  check('gleicher Standort, kein Überlapp -> frei',
    !ctx.hasColleagueOverlap_(a, '2026-06-22', '2026-06-23', requests, employees));
  check('anderer Standort blockiert nicht',
    !ctx.hasColleagueOverlap_(employees[2], '2026-06-16', '2026-06-17', requests, employees));
  check('abgelehnter Kollegen-Antrag blockiert nicht',
    !ctx.hasColleagueOverlap_(a, '2026-07-02', '2026-07-02', requests, employees));

  // NRW und Hoffnungsohr zählen als derselbe Standort
  const mixed = [
    { Email: 'a@firma.de', Standort: 'Hoffnungsohr' },
    { Email: 'x@firma.de', Standort: 'NRW' }
  ];
  const mixedReqs = [{ ID: 'x1', Email: 'x@firma.de', Von: '2026-06-15', Bis: '2026-06-19', Status: 'genehmigt' }];
  check('NRW == Hoffnungsohr (gleiche Gruppe)',
    ctx.hasColleagueOverlap_(mixed[0], '2026-06-16', '2026-06-17', mixedReqs, mixed));
})();

// --- Kollegen-Sperre (API-Ablauf) ---
(function () {
  const ctx = loadContext();
  ctx.setupSheets();
  ctx.seedHolidays_(2026);
  addEmployee(ctx, { email: 'a@firma.de', name: 'Anna', standort: 'Hoffnungsohr', password: 'annapass1' });
  addEmployee(ctx, { email: 'b@firma.de', name: 'Ben', standort: 'Hoffnungsohr', password: 'benpass12' });
  addEmployee(ctx, { email: 'c@firma.de', name: 'Cem', standort: 'Eifelohr', password: 'cempass12' });
  const anna = ctx.apiLogin('a@firma.de', 'annapass1');
  const ben = ctx.apiLogin('b@firma.de', 'benpass12');
  const cem = ctx.apiLogin('c@firma.de', 'cempass12');

  check('Anna Antrag ok', ctx.apiSubmitRequest(anna.token, '2026-06-15', '2026-06-17', false, false, '').ok);
  check('gleicher Standort überlappend blockiert',
    throws(() => ctx.apiSubmitRequest(ben.token, '2026-06-16', '2026-06-18', false, false, '')));
  check('anderer Standort überlappend erlaubt',
    ctx.apiSubmitRequest(cem.token, '2026-06-16', '2026-06-18', false, false, '').ok);
  check('gleicher Standort, anderer Zeitraum ok',
    ctx.apiSubmitRequest(ben.token, '2026-06-22', '2026-06-24', false, false, '').ok);
})();

// --- Migration: Name/Standort in Anträge ---
(function () {
  const ctx = loadContext();
  ctx.setupSheets();
  addEmployee(ctx, { email: 'ben@firma.de', name: 'Ben', standort: 'Hoffnungsohr', password: 'benpass12' });

  // Alten Anträge-Tab (ohne Name/Standort) simulieren.
  const sheet = ctx.SpreadsheetApp.getActive().getSheetByName(ctx.SHEET_REQUESTS);
  const old = ['ID', 'Email', 'Von', 'Bis', 'HalberStart', 'HalberEnde', 'Tage',
    'Status', 'Genehmiger', 'Erstellt', 'Entschieden', 'Notiz'];
  sheet.getRange(1, 1, 2, 14).clearContent();
  sheet.getRange(1, 1, 1, old.length).setValues([old]);
  sheet.getRange(2, 1, 1, old.length).setValues([[
    'A1', 'ben@firma.de', '2026-12-21', '2026-12-23', 'nein', 'nein', 3,
    'genehmigt', 'chef@firma.de', '', '', 'Winter'
  ]]);

  ctx.migrateRequestsSheet_();
  const data = ctx.readTable_(ctx.SHEET_REQUESTS);
  check('Anträge-Header auf neue Struktur migriert',
    data.headers.length === ctx.REQ_HEADERS.length && data.headers[2] === 'Name' && data.headers[3] === 'Standort');
  const r = data.rows[0];
  check('Name aus Mitarbeiter nachgetragen', r.Name === 'Ben');
  check('Standort aus Mitarbeiter nachgetragen', r.Standort === 'Hoffnungsohr');
  check('Bestehende Werte bleiben erhalten', String(r.ID) === 'A1' && Number(r.Tage) === 3 && r.Notiz === 'Winter');
  check('Migration ist idempotent', (ctx.migrateRequestsSheet_(), ctx.readTable_(ctx.SHEET_REQUESTS).rows.length === 1));
})();

// --- Admin-Storno ---
(function () {
  const ctx = loadContext();
  ctx.setupSheets();
  addEmployee(ctx, { email: 'chef@firma.de', name: 'Chef', rolle: 'admin', password: 'chefpass1' });
  addEmployee(ctx, { email: 'ben@firma.de', name: 'Ben', anspruch: 28, password: 'benpass12' });
  const ben = ctx.apiLogin('ben@firma.de', 'benpass12');
  const chef = ctx.apiLogin('chef@firma.de', 'chefpass1');
  const sub = ctx.apiSubmitRequest(ben.token, '2026-12-21', '2026-12-23', false, false, '');

  check('offener Antrag nicht stornierbar', throws(() => ctx.apiCancelApprovedRequest(chef.token, sub.id, '')));
  check('Nicht-Admin darf nicht stornieren', throws(() => ctx.apiCancelApprovedRequest(ben.token, sub.id, '')));

  ctx.apiDecideRequest(chef.token, sub.id, true, '');
  const before = ctx.apiAdminOverview(chef.token);
  check('genehmigter Urlaub erscheint in Übersicht', before.approved.some(r => r.id === sub.id));
  const balBefore = ctx.apiGetDashboard(ben.token).balance.resturlaub;

  const res = ctx.apiCancelApprovedRequest(chef.token, sub.id, '');
  check('Storno meldet storniert', res.status === ctx.STATUS_CANCELLED);
  const balAfter = ctx.apiGetDashboard(ben.token).balance.resturlaub;
  check('Tage nach Storno gutgeschrieben', balAfter > balBefore);
  const after = ctx.apiAdminOverview(chef.token);
  check('stornierter Urlaub weg aus Übersicht', !after.approved.some(r => r.id === sub.id));
  check('erneuter Storno wirft', throws(() => ctx.apiCancelApprovedRequest(chef.token, sub.id, '')));
  check('Mitarbeiter über Storno benachrichtigt',
    ctx.__sentMails.some(m => /storniert/i.test(m.subject) && m.to === 'ben@firma.de'));
})();

// --- Standort-Kalender (Monatsübersicht) ---
(function () {
  const ctx = loadContext();
  ctx.setupSheets();
  addEmployee(ctx, { email: 'chef@firma.de', name: 'Chef', rolle: 'admin', standort: 'Hoffnungsohr', password: 'chefpass1' });
  addEmployee(ctx, { email: 'a@firma.de', name: 'Anna', standort: 'Hoffnungsohr', password: 'annapass1' });
  addEmployee(ctx, { email: 'b@firma.de', name: 'Ben', standort: 'Hoffnungsohr', password: 'benpass12' });
  addEmployee(ctx, { email: 'c@firma.de', name: 'Cem', standort: 'Eifelohr', password: 'cempass12' });
  const chef = ctx.apiLogin('chef@firma.de', 'chefpass1');
  const anna = ctx.apiLogin('a@firma.de', 'annapass1');
  const ben = ctx.apiLogin('b@firma.de', 'benpass12');
  const cem = ctx.apiLogin('c@firma.de', 'cempass12');

  const ra = ctx.apiSubmitRequest(anna.token, '2027-03-16', '2027-03-18', false, false, '');
  ctx.apiDecideRequest(chef.token, ra.id, true, '');
  ctx.apiSubmitRequest(ben.token, '2027-03-23', '2027-03-25', false, false, ''); // bleibt offen
  const rc = ctx.apiSubmitRequest(cem.token, '2027-03-16', '2027-03-18', false, false, ''); // Eifelohr
  ctx.apiDecideRequest(chef.token, rc.id, true, '');

  const cal = ctx.apiStandortCalendar(anna.token);
  check('Kalender: Standort gesetzt', cal.standort === 'Hoffnungsohr');
  const emails = cal.eintraege.map(e => e.email).sort();
  check('Kalender: nur eigener Standort', emails.join(',') === 'a@firma.de,b@firma.de');
  check('Kalender: anderer Standort ausgeschlossen', !cal.eintraege.some(e => e.email === 'c@firma.de'));
  const annaEntry = cal.eintraege.filter(e => e.email === 'a@firma.de')[0];
  check('Kalender: self-Flag + Datum + Status', annaEntry.self === true && annaEntry.von === '2027-03-16' && annaEntry.status === 'genehmigt');
  const benEntry = cal.eintraege.filter(e => e.email === 'b@firma.de')[0];
  check('Kalender: offener Antrag enthalten', benEntry && benEntry.status === 'offen' && benEntry.self === false);

  // Admin-Kalender: alle Standorte, Standort je Eintrag, nur Admin.
  check('Admin-Kalender nur für Admin', throws(() => ctx.apiAdminCalendar(anna.token)));
  const adm = ctx.apiAdminCalendar(chef.token);
  const admEmails = adm.eintraege.map(e => e.email).sort();
  check('Admin-Kalender enthält alle Standorte', admEmails.join(',') === 'a@firma.de,b@firma.de,c@firma.de');
  const cemEntry = adm.eintraege.filter(e => e.email === 'c@firma.de')[0];
  check('Admin-Kalender: Standort je Eintrag', cemEntry && cemEntry.standort === 'Eifelohr');
})();

// --- Backup ---
(function () {
  const ctx = loadContext();
  ctx.setupSheets();
  const url1 = ctx.backupNow_();
  check('Backup liefert URL', typeof url1 === 'string' && url1.length > 0);
  for (let i = 0; i < 15; i++) ctx.backupNow_();
  let count = 0; const it = ctx.getOrCreateBackupFolder_().getFiles();
  while (it.hasNext()) { it.next(); count++; }
  check('nur BACKUP_KEEP Backups behalten', count === ctx.BACKUP_KEEP);
  ctx.enableWeeklyBackup();
  ctx.enableWeeklyBackup();
  const tr = ctx.ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'weeklyBackup_');
  check('genau ein Backup-Trigger', tr.length === 1);
})();

// =========================================================================
console.log('\n' + passed + ' bestanden, ' + failed + ' fehlgeschlagen.');
if (failed > 0) {
  console.log('Fehlgeschlagen:\n - ' + failures.join('\n - '));
  process.exit(1);
}
