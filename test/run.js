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
  'Vacation.js', 'Email.js', 'Setup.js', 'Code.js'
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
  const hash = ctx.hashPassword_(o.password || 'start123', salt);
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
  check('resturlaub = 30+5-5 = 30', near(b.resturlaub, 30));
  check('verfügbar = 28', near(b.verfuegbar, 28));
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
  check('verifyPassword korrekt', ctx.verifyPassword_('geheim123', salt, h1));
  check('verifyPassword falsch', !ctx.verifyPassword_('falsch', salt, h1));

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
  check('offen reduziert verfügbar', near(dash.balance.verfuegbar, 28 - 3));
  check('resturlaub noch voll (nur offen)', near(dash.balance.resturlaub, 28));

  const chef = ctx.apiLogin('chef@firma.de', 'chefpass1');
  check('Nicht-Admin darf nicht entscheiden', throws(() => ctx.apiDecideRequest(ben.token, sub.id, true, '')));
  const overview = ctx.apiAdminOverview(chef.token);
  check('Admin sieht offenen Antrag', overview.pending.length === 1 && overview.pending[0].name === 'Ben');

  ctx.apiDecideRequest(chef.token, sub.id, true, '');
  const after = ctx.apiGetDashboard(ben.token);
  check('nach Genehmigung resturlaub = 25', near(after.balance.resturlaub, 25));
  check('Mitarbeiter über Genehmigung informiert', ctx.__sentMails.some(m => /ben@firma.de/.test(m.to) && /genehmigt/i.test(m.subject)));
  check('bereits entschiedenen Antrag erneut entscheiden wirft', throws(() => ctx.apiDecideRequest(chef.token, sub.id, false, '')));

  // Zweiter Antrag + Abbruch
  const sub2 = ctx.apiSubmitRequest(ben.token, '2026-06-08', '2026-06-09', false, false, '');
  check('Überschneidung wird abgelehnt', throws(() => ctx.apiSubmitRequest(ben.token, '2026-06-09', '2026-06-10', false, false, '')));
  ctx.apiCancelRequest(ben.token, sub2.id);
  const after2 = ctx.apiGetDashboard(ben.token);
  check('nach Abbruch keine offenen Tage', near(after2.balance.offen, 0));
})();

// =========================================================================
console.log('\n' + passed + ' bestanden, ' + failed + ' fehlgeschlagen.');
if (failed > 0) {
  console.log('Fehlgeschlagen:\n - ' + failures.join('\n - '));
  process.exit(1);
}
