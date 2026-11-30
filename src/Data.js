/**
 * Datenschicht: liest und schreibt die Tabs des gebundenen Google Sheets.
 * Alle Zugriffe laufen über Spaltenüberschriften, damit das Sheet von Hand
 * lesbar und erweiterbar bleibt.
 */

function ss_() {
  return SpreadsheetApp.getActive();
}

function getSheet_(name) {
  var sheet = ss_().getSheetByName(name);
  if (!sheet) {
    throw new Error('Tab "' + name + '" fehlt. Bitte im Menü "Urlaubstool" die Einrichtung ausführen.');
  }
  return sheet;
}

/**
 * Liest einen Tab als Liste von Objekten (Schlüssel = Spaltenüberschrift).
 * Jedes Objekt erhält zusätzlich _row (1-basierte Zeilennummer im Sheet).
 */
function readTable_(name) {
  var sheet = getSheet_(name);
  var values = sheet.getDataRange().getValues();
  if (!values || values.length === 0) return { headers: [], rows: [] };
  var headers = values[0].map(function (h) { return String(h).trim(); });
  var rows = [];
  for (var i = 1; i < values.length; i++) {
    var raw = values[i];
    var empty = raw.every(function (c) { return c === '' || c === null; });
    if (empty) continue;
    var obj = {};
    for (var j = 0; j < headers.length; j++) {
      obj[headers[j]] = raw[j];
    }
    obj._row = i + 1;
    rows.push(obj);
  }
  return { headers: headers, rows: rows };
}

/** Index der Spalte (0-basiert) anhand der Überschrift, oder -1. */
function colIndex_(headers, name) {
  for (var i = 0; i < headers.length; i++) {
    if (headers[i] === name) return i;
  }
  return -1;
}

/** Schreibt einen einzelnen Zellwert anhand Zeilennummer und Spaltenüberschrift. */
function setCell_(name, row, header, value) {
  var sheet = getSheet_(name);
  var headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0]
    .map(function (h) { return String(h).trim(); });
  var ci = colIndex_(headers, header);
  if (ci < 0) throw new Error('Spalte "' + header + '" fehlt in Tab "' + name + '".');
  sheet.getRange(row, ci + 1).setValue(value);
}

/** Setzt mehrere Spalten einer Zeile in einem Rutsch. */
function setCells_(name, row, patch) {
  var sheet = getSheet_(name);
  var headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0]
    .map(function (h) { return String(h).trim(); });
  Object.keys(patch).forEach(function (header) {
    var ci = colIndex_(headers, header);
    if (ci < 0) throw new Error('Spalte "' + header + '" fehlt in Tab "' + name + '".');
    sheet.getRange(row, ci + 1).setValue(patch[header]);
  });
}

/** Hängt ein Objekt als neue Zeile an, geordnet nach den gegebenen Headern. */
function appendRow_(name, headers, obj) {
  var sheet = getSheet_(name);
  var row = headers.map(function (h) {
    return Object.prototype.hasOwnProperty.call(obj, h) ? obj[h] : '';
  });
  sheet.appendRow(row);
}

// --- Mitarbeiter ---------------------------------------------------------

function findEmployeeByEmail_(email) {
  if (!email) return null;
  var target = String(email).trim().toLowerCase();
  var rows = readTable_(SHEET_EMPLOYEES).rows;
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i].Email).trim().toLowerCase() === target) return rows[i];
  }
  return null;
}

function listEmployees_() {
  return readTable_(SHEET_EMPLOYEES).rows;
}

// --- Anträge -------------------------------------------------------------

function listRequests_() {
  return readTable_(SHEET_REQUESTS).rows;
}

function listRequestsForEmail_(email) {
  var target = String(email).trim().toLowerCase();
  return listRequests_().filter(function (r) {
    return String(r.Email).trim().toLowerCase() === target;
  });
}

function findRequestById_(id) {
  var rows = listRequests_();
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i].ID) === String(id)) return rows[i];
  }
  return null;
}

// --- Feiertage -----------------------------------------------------------

function listHolidays_() {
  return readTable_(SHEET_HOLIDAYS).rows;
}
