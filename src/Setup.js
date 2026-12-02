/**
 * Einrichtung und Verwaltung direkt aus dem Google Sheet heraus.
 * Legt die Tabs an, befüllt Feiertage, erzeugt Startpasswörter und
 * aktualisiert den Saldo-Tab.
 */

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('Urlaubstool')
    .addItem('1. Tabs einrichten', 'setupSheets')
    .addItem('2. Feiertage & freie Tage befüllen', 'seedHolidaysMenu')
    .addItem('3. Automatische Jahres-Erneuerung aktivieren', 'enableYearlyTrigger')
    .addSeparator()
    .addItem('Startpasswort für markierte Zeile erzeugen', 'generateStartPasswordForSelection')
    .addItem('Saldo-Tab aktualisieren', 'refreshBalanceSheet')
    .addSeparator()
    .addItem('Backup jetzt erstellen', 'backupNowMenu')
    .addItem('Automatisches wöchentliches Backup aktivieren', 'enableWeeklyBackup')
    .addToUi();
}

/** Legt alle Tabs mit Überschriften an (idempotent). */
function setupSheets() {
  var book = ss_();
  ensureSheetWithHeaders_(book, SHEET_EMPLOYEES, EMP_HEADERS);
  ensureSheetWithHeaders_(book, SHEET_REQUESTS, REQ_HEADERS);
  ensureSheetWithHeaders_(book, SHEET_HOLIDAYS, HOL_HEADERS);
  ensureSheetWithHeaders_(book, SHEET_OVERTIME, OT_HEADERS);
  ensureSheetWithHeaders_(book, SHEET_BALANCE, BAL_HEADERS);

  // Bestehende Anträge auf neue Spalten (Name, Standort) bringen.
  migrateRequestsSheet_();

  // Beispielzeile für Mitarbeiter, falls leer.
  var emp = book.getSheetByName(SHEET_EMPLOYEES);
  if (emp.getLastRow() < 2) {
    emp.appendRow([
      'admin@firma.de', 'Verwaltung', 'Hoffnungsohr', ROLE_ADMIN,
      30, 0, DEFAULT_WORKDAYS, 'ja', '', '', 'ja'
    ]);
  }
  toast_('Tabs sind eingerichtet. Jetzt Mitarbeiter im Tab "Mitarbeiter" pflegen.');
}

/**
 * Bringt den Anträge-Tab auf die aktuelle Spaltenstruktur (REQ_HEADERS).
 * Ergänzt fehlende Spalten wie Name/Standort, trägt diese für bestehende
 * Zeilen aus dem Mitarbeiter-Tab nach und erhält alle übrigen Werte.
 * Idempotent: passt die Struktur schon, passiert nichts.
 */
function migrateRequestsSheet_() {
  var book = ss_();
  var sheet = book.getSheetByName(SHEET_REQUESTS);
  if (!sheet) return;
  var data = readTable_(SHEET_REQUESTS);
  var cur = data.headers;
  var matches = cur.length === REQ_HEADERS.length && REQ_HEADERS.every(function (h, i) {
    return cur[i] === h;
  });
  if (matches) return;

  var empByEmail = {};
  listEmployees_().forEach(function (e) {
    if (e.Email) empByEmail[String(e.Email).trim().toLowerCase()] = e;
  });
  var rows = data.rows.map(function (r) {
    var emp = empByEmail[String(r.Email).trim().toLowerCase()];
    return REQ_HEADERS.map(function (h) {
      if (h === 'Name') return r.Name || (emp ? emp.Name : '');
      if (h === 'Standort') return r.Standort || (emp ? emp.Standort : '');
      return Object.prototype.hasOwnProperty.call(r, h) ? r[h] : '';
    });
  });

  var wipeCols = Math.max(cur.length, REQ_HEADERS.length);
  if (sheet.getLastRow() > 0) {
    sheet.getRange(1, 1, sheet.getLastRow(), wipeCols).clearContent();
  }
  sheet.getRange(1, 1, 1, REQ_HEADERS.length).setValues([REQ_HEADERS]).setFontWeight('bold');
  sheet.setFrozenRows(1);
  if (rows.length) {
    sheet.getRange(2, 1, rows.length, REQ_HEADERS.length).setValues(rows);
  }
}

function ensureSheetWithHeaders_(book, name, headers) {
  var sheet = book.getSheetByName(name);
  if (!sheet) sheet = book.insertSheet(name);
  var current = sheet.getRange(1, 1, 1, Math.max(headers.length, sheet.getLastColumn() || 1)).getValues()[0];
  var needsHeader = !current[0];
  if (needsHeader) {
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet.getRange(1, 1, 1, headers.length).setFontWeight('bold');
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function seedHolidaysMenu() {
  var year = new Date().getFullYear();
  var added = seedHolidays_(year) + seedHolidays_(year + 1);
  toast_(added + ' Feiertage/freie Tage für ' + year + ' und ' + (year + 1) + ' ergänzt.');
}

/**
 * Fügt fehlende freie Tage eines Jahres hinzu: gesetzliche Feiertage NRW/RLP
 * sowie die firmenfreien Tage (Heiligabend, Silvester, Weiberfastnacht,
 * Rosenmontag). Rückgabe: Anzahl der neu ergänzten Zeilen.
 */
function seedHolidays_(year) {
  setupSheets();
  var existing = {};
  listHolidays_().forEach(function (h) {
    var iso = normalizeDateValue_(h.Datum);
    if (iso) existing[iso + '|' + String(h.Standort).toUpperCase()] = true;
  });
  var toAdd = computeAllFreeDays_(year).filter(function (h) {
    return !existing[h.Datum + '|' + h.Standort];
  });
  toAdd.forEach(function (h) {
    appendRow_(SHEET_HOLIDAYS, HOL_HEADERS, h);
  });
  return toAdd.length;
}

/**
 * Aktiviert einen jährlichen Zeit-Trigger, der die freien Tage für das
 * laufende und das nächste Jahr automatisch ergänzt. Idempotent.
 */
function enableYearlyTrigger() {
  var exists = ScriptApp.getProjectTriggers().some(function (t) {
    return t.getHandlerFunction() === 'annualSeed_';
  });
  if (!exists) {
    ScriptApp.newTrigger('annualSeed_')
      .timeBased().onMonthDay(1).atHour(3).create();
  }
  annualSeed_();
  toast_('Automatische Jahres-Erneuerung ist aktiv. Feiertage werden künftig von selbst ergänzt.');
}

/** Vom Zeit-Trigger aufgerufen: ergänzt freie Tage für dieses und nächstes Jahr. */
function annualSeed_() {
  var year = new Date().getFullYear();
  seedHolidays_(year);
  seedHolidays_(year + 1);
}

/**
 * Erzeugt ein zufälliges Startpasswort für die aktuell markierte Mitarbeiterzeile,
 * speichert dessen Hash und zeigt das Klartext-Passwort einmalig an.
 */
function generateStartPasswordForSelection() {
  var book = ss_();
  var sheet = book.getActiveSheet();
  if (sheet.getName() !== SHEET_EMPLOYEES) {
    SpreadsheetApp.getUi().alert('Bitte zuerst eine Zeile im Tab "' + SHEET_EMPLOYEES + '" markieren.');
    return;
  }
  var row = sheet.getActiveRange().getRow();
  if (row < 2) {
    SpreadsheetApp.getUi().alert('Bitte eine Mitarbeiterzeile (nicht die Überschrift) markieren.');
    return;
  }
  var data = readTable_(SHEET_EMPLOYEES);
  var emp = data.rows.filter(function (r) { return r._row === row; })[0];
  if (!emp || !emp.Email) {
    SpreadsheetApp.getUi().alert('In dieser Zeile fehlt eine E-Mail-Adresse.');
    return;
  }
  var password = generateReadablePassword_();
  var salt = randomSalt_();
  var hash = storedHash_(password, salt);
  setCells_(SHEET_EMPLOYEES, row, {
    'Salt': salt, 'PasswortHash': hash, 'PasswortWechseln': 'ja'
  });
  SpreadsheetApp.getUi().alert(
    'Startpasswort für ' + emp.Email + ':\n\n' + password +
    '\n\nBitte dem Mitarbeiter sicher mitteilen. Beim ersten Login legt er sein eigenes Passwort fest. ' +
    'Dieses Fenster wird nicht erneut angezeigt.'
  );
}

function generateReadablePassword_() {
  var alphabet = 'abcdefghijkmnpqrstuvwxyz23456789'; // ohne leicht verwechselbare Zeichen
  var out = '';
  for (var i = 0; i < 12; i++) {
    out += alphabet.charAt(Math.floor(Math.random() * alphabet.length));
    if (i === 3 || i === 7) out += '-';
  }
  return out;
}

/** Schreibt den Saldo-Tab für alle aktiven Mitarbeiter (laufendes Jahr) neu. */
function refreshBalanceSheet() {
  setupSheets();
  var year = new Date().getFullYear();
  var sheet = getSheet_(SHEET_BALANCE);
  var holidayIndex = buildHolidayIndex_(listHolidays_());
  var requests = listRequests_();
  var overtime = listOvertime_();
  var rows = [];
  listEmployees_().forEach(function (emp) {
    if (!emp.Email) return;
    var b = computeBalance_(emp, year, requests, holidayIndex);
    var ot = computeOvertimeBalance_(b.email, overtime);
    rows.push([
      b.email, b.name, b.jahr, b.anspruch, b.uebertrag,
      b.genehmigt, b.offen, b.betriebsschliessung, b.resturlaub, ot.saldo
    ]);
  });
  // Überschrift sicherstellen (falls der Saldo-Tab aus einer früheren Version stammt).
  sheet.getRange(1, 1, 1, BAL_HEADERS.length).setValues([BAL_HEADERS]).setFontWeight('bold');
  // Alles unter der Überschrift leeren und neu schreiben.
  if (sheet.getLastRow() > 1) {
    sheet.getRange(2, 1, sheet.getLastRow() - 1, BAL_HEADERS.length).clearContent();
  }
  if (rows.length > 0) {
    sheet.getRange(2, 1, rows.length, BAL_HEADERS.length).setValues(rows);
  }
  toast_('Saldo für ' + rows.length + ' Mitarbeiter aktualisiert (Jahr ' + year + ').');
}

// --- Backup ---------------------------------------------------------------

var BACKUP_FOLDER_NAME = 'easyHoliday Backups';
var BACKUP_KEEP = 12; // so viele jüngste Backups werden behalten

/** Erstellt sofort eine datierte Kopie der Tabelle im Backup-Ordner. */
function backupNow_() {
  var book = ss_();
  var file = DriveApp.getFileById(book.getId());
  var folder = getOrCreateBackupFolder_();
  var tz = book.getSpreadsheetTimeZone() || 'Europe/Berlin';
  var stamp = Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd_HH-mm-ss');
  var copy = file.makeCopy('Urlaub Backup ' + stamp, folder);
  pruneBackups_(folder);
  return copy.getUrl();
}

function getOrCreateBackupFolder_() {
  var it = DriveApp.getFoldersByName(BACKUP_FOLDER_NAME);
  if (it.hasNext()) return it.next();
  return DriveApp.createFolder(BACKUP_FOLDER_NAME);
}

/** Behält nur die BACKUP_KEEP jüngsten Backups, ältere wandern in den Papierkorb. */
function pruneBackups_(folder) {
  var files = [];
  var it = folder.getFiles();
  while (it.hasNext()) files.push(it.next());
  files.sort(function (a, b) {
    return b.getDateCreated().getTime() - a.getDateCreated().getTime();
  });
  for (var i = BACKUP_KEEP; i < files.length; i++) {
    files[i].setTrashed(true);
  }
}

/** Menüpunkt: Backup sofort erstellen und Link anzeigen. */
function backupNowMenu() {
  var url = backupNow_();
  SpreadsheetApp.getUi().alert('Backup erstellt. Es liegt im Google-Drive-Ordner "' +
    BACKUP_FOLDER_NAME + '".\n\n' + url);
}

/** Aktiviert einen wöchentlichen Backup-Trigger (montags) und sichert sofort. */
function enableWeeklyBackup() {
  var exists = ScriptApp.getProjectTriggers().some(function (t) {
    return t.getHandlerFunction() === 'weeklyBackup_';
  });
  if (!exists) {
    ScriptApp.newTrigger('weeklyBackup_')
      .timeBased().onWeekDay(ScriptApp.WeekDay.MONDAY).atHour(2).create();
  }
  backupNow_();
  SpreadsheetApp.getUi().alert('Automatisches wöchentliches Backup ist aktiv (montags). ' +
    'Ein erstes Backup wurde eben erstellt und liegt im Ordner "' + BACKUP_FOLDER_NAME + '".');
}

/** Vom Zeit-Trigger aufgerufen. */
function weeklyBackup_() {
  backupNow_();
}

function toast_(msg) {
  try { ss_().toast(msg, 'Urlaubstool', 6); } catch (e) { Logger.log(msg); }
}
