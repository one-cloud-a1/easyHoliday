/**
 * Einstiegspunkt der Web-App und die vom Browser (google.script.run)
 * aufgerufene API. Jede API-Funktion erwartet als erstes Argument das
 * Sitzungs-Token (außer apiLogin).
 */

function doGet() {
  return HtmlService.createTemplateFromFile('index')
    .evaluate()
    .setTitle('Urlaubstool')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

/** Erlaubt das Einbinden weiterer HTML-Dateien (CSS/JS). */
function include(filename) {
  return HtmlService.createHtmlOutputFromFile(filename).getContent();
}

// --- API ----------------------------------------------------------------

function apiLogin(email, password) {
  return doLogin_(email, password);
}

function apiLogout(token) {
  destroySession_(token);
  return { ok: true };
}

function apiSetPassword(token, oldPassword, newPassword) {
  return doSetPassword_(token, oldPassword, newPassword);
}

/** Dashboard-Daten des angemeldeten Mitarbeiters. */
function apiGetDashboard(token) {
  var emp = requireAuth_(token);
  var year = new Date().getFullYear();
  var holidayIndex = buildHolidayIndex_(listHolidays_());
  var requests = listRequests_();
  var balance = computeBalance_(emp, year, requests, holidayIndex);

  var mine = requests
    .filter(function (r) { return String(r.Email).toLowerCase() === balance.email; })
    .map(function (r) { return publicRequest_(r); })
    .sort(byVonDesc_);

  return {
    user: publicUser_(emp),
    balance: balance,
    requests: mine,
    isAdmin: String(emp.Rolle).toLowerCase() === ROLE_ADMIN
  };
}

/** Neuen Urlaubsantrag anlegen. */
function apiSubmitRequest(token, vonIso, bisIso, halberStart, halberEnde, notiz) {
  var emp = requireAuth_(token);
  var von = normalizeDateValue_(vonIso);
  var bis = normalizeDateValue_(bisIso);
  if (!von || !bis) throw new Error('Bitte Start- und Enddatum angeben.');
  if (dateFromIso_(bis) < dateFromIso_(von)) throw new Error('Das Enddatum liegt vor dem Startdatum.');

  var holidayIndex = buildHolidayIndex_(listHolidays_());
  var days = computeRequestDays_(emp, von, bis, halberStart, halberEnde, holidayIndex);
  if (days.total <= 0) throw new Error('Der Zeitraum enthält keine Arbeitstage.');

  var existing = listRequests_();
  if (hasOverlap_(emp.Email, von, bis, existing)) {
    throw new Error('Der Zeitraum überschneidet sich mit einem bestehenden Antrag.');
  }

  var id = 'A' + Date.now() + '-' + Math.floor(Math.random() * 1000);
  var record = {
    ID: id,
    Email: String(emp.Email).toLowerCase(),
    Von: von,
    Bis: bis,
    HalberStart: isBoolish_(halberStart) ? 'ja' : 'nein',
    HalberEnde: isBoolish_(halberEnde) ? 'ja' : 'nein',
    Tage: days.total,
    Status: STATUS_PENDING,
    Genehmiger: '',
    Erstellt: new Date(),
    Entschieden: '',
    Notiz: notiz ? String(notiz).slice(0, 500) : ''
  };
  appendRow_(SHEET_REQUESTS, REQ_HEADERS, record);
  notifyAdminsNewRequest_(emp, record);
  return { ok: true, id: id, tage: days.total };
}

/** Eigenen, noch offenen Antrag zurückziehen. */
function apiCancelRequest(token, id) {
  var emp = requireAuth_(token);
  var req = findRequestById_(id);
  if (!req) throw new Error('Antrag nicht gefunden.');
  if (String(req.Email).toLowerCase() !== String(emp.Email).toLowerCase()) {
    throw new Error('Das ist nicht dein Antrag.');
  }
  if (String(req.Status).toLowerCase() !== STATUS_PENDING) {
    throw new Error('Nur offene Anträge können zurückgezogen werden.');
  }
  setCells_(SHEET_REQUESTS, req._row, { 'Status': STATUS_CANCELLED, 'Entschieden': new Date() });
  return { ok: true };
}

// --- Admin ---------------------------------------------------------------

/** Team-Übersicht: Salden aller Mitarbeiter + offene Anträge. */
function apiAdminOverview(token) {
  requireAdmin_(token);
  var year = new Date().getFullYear();
  var holidayIndex = buildHolidayIndex_(listHolidays_());
  var requests = listRequests_();
  var employees = listEmployees_().filter(function (e) { return e.Email; });

  var team = employees.map(function (emp) {
    return computeBalance_(emp, year, requests, holidayIndex);
  });

  var pending = requests
    .filter(function (r) { return String(r.Status).toLowerCase() === STATUS_PENDING; })
    .map(function (r) {
      var pr = publicRequest_(r);
      var emp = findEmployeeByEmail_(r.Email);
      pr.name = emp ? emp.Name : r.Email;
      pr.standort = emp ? emp.Standort : '';
      return pr;
    })
    .sort(byVonAsc_);

  return { jahr: year, team: team, pending: pending };
}

/** Antrag genehmigen oder ablehnen. */
function apiDecideRequest(token, id, approve, note) {
  var admin = requireAdmin_(token);
  var req = findRequestById_(id);
  if (!req) throw new Error('Antrag nicht gefunden.');
  if (String(req.Status).toLowerCase() !== STATUS_PENDING) {
    throw new Error('Dieser Antrag wurde bereits bearbeitet.');
  }
  var newStatus = approve ? STATUS_APPROVED : STATUS_REJECTED;
  setCells_(SHEET_REQUESTS, req._row, {
    'Status': newStatus,
    'Genehmiger': String(admin.Email).toLowerCase(),
    'Entschieden': new Date(),
    'Notiz': note ? String(note).slice(0, 500) : req.Notiz
  });
  var emp = findEmployeeByEmail_(req.Email);
  var updated = findRequestById_(id);
  notifyEmployeeDecision_(emp, updated, approve);
  return { ok: true, status: newStatus };
}

// --- Helfer --------------------------------------------------------------

function publicRequest_(r) {
  return {
    id: String(r.ID),
    email: String(r.Email).toLowerCase(),
    von: normalizeDateValue_(r.Von),
    bis: normalizeDateValue_(r.Bis),
    halberStart: isBoolish_(r.HalberStart),
    halberEnde: isBoolish_(r.HalberEnde),
    tage: Number(r.Tage) || 0,
    status: String(r.Status).toLowerCase(),
    notiz: r.Notiz || ''
  };
}

function byVonDesc_(a, b) { return String(b.von).localeCompare(String(a.von)); }
function byVonAsc_(a, b) { return String(a.von).localeCompare(String(b.von)); }
