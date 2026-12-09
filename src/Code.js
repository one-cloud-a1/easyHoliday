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

  var allOvertime = listOvertime_();
  var overtime = computeOvertimeBalance_(balance.email, allOvertime);
  var myOvertime = allOvertime
    .filter(function (r) { return String(r.Email).toLowerCase() === balance.email; })
    .map(function (r) { return publicOvertime_(r); })
    .sort(byDatumDesc_);

  return {
    user: publicUser_(emp),
    balance: balance,
    requests: mine,
    overtime: overtime,
    overtimeEntries: myOvertime,
    isAdmin: String(emp.Rolle).toLowerCase() === ROLE_ADMIN
  };
}

/**
 * Urlaube aller Kollegen des eigenen Standorts (für die Monatsübersicht).
 * Liefert genehmigte und offene Zeiträume; das Frontend filtert je Monat.
 */
function apiStandortCalendar(token) {
  var me = requireAuth_(token);
  var myKey = standortKey_(me.Standort);
  var byEmail = {};
  listEmployees_().forEach(function (e) {
    if (e.Email && standortKey_(e.Standort) === myKey) {
      byEmail[String(e.Email).toLowerCase()] = e;
    }
  });
  var myEmail = String(me.Email).toLowerCase();
  var eintraege = [];
  listRequests_().forEach(function (r) {
    var st = String(r.Status).toLowerCase();
    if (st !== STATUS_APPROVED && st !== STATUS_PENDING) return;
    var email = String(r.Email).toLowerCase();
    var emp = byEmail[email];
    if (!emp) return;
    var von = normalizeDateValue_(r.Von), bis = normalizeDateValue_(r.Bis);
    if (!von || !bis) return;
    eintraege.push({
      name: emp.Name || email,
      email: email,
      von: von,
      bis: bis,
      status: st,
      self: email === myEmail
    });
  });
  return { standort: me.Standort, heute: normalizeDateValue_(new Date()), eintraege: eintraege };
}

/**
 * Monatsübersicht für die Verwaltung: Urlaube ALLER Mitarbeiter (alle
 * Standorte), damit Überschneidungen sichtbar werden. Je Eintrag mit Standort.
 */
function apiAdminCalendar(token) {
  requireAdmin_(token);
  var byEmail = {};
  listEmployees_().forEach(function (e) {
    if (e.Email) byEmail[String(e.Email).toLowerCase()] = e;
  });
  var eintraege = [];
  listRequests_().forEach(function (r) {
    var st = String(r.Status).toLowerCase();
    if (st !== STATUS_APPROVED && st !== STATUS_PENDING) return;
    var email = String(r.Email).toLowerCase();
    var emp = byEmail[email];
    var von = normalizeDateValue_(r.Von), bis = normalizeDateValue_(r.Bis);
    if (!von || !bis) return;
    eintraege.push({
      name: emp ? (emp.Name || email) : email,
      email: email,
      standort: emp ? emp.Standort : '',
      von: von,
      bis: bis,
      status: st,
      self: false
    });
  });
  return { standort: 'alle Standorte', heute: normalizeDateValue_(new Date()), eintraege: eintraege };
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
  if (hasColleagueOverlap_(emp, von, bis, existing, listEmployees_())) {
    throw new Error('In diesem Zeitraum ist bereits ein Kollege deines Standorts im Urlaub. Bitte einen anderen Zeitraum wählen.');
  }

  var id = 'A' + Date.now() + '-' + Math.floor(Math.random() * 1000);
  var record = {
    ID: id,
    Email: String(emp.Email).toLowerCase(),
    Name: emp.Name || '',
    Standort: emp.Standort || '',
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

// --- Überstunden ---------------------------------------------------------

/** Mitarbeiter meldet geleistete Überstunden ('plus') oder beantragt Abbau ('minus'). */
function apiReportOvertime(token, datumIso, stunden, art, notiz) {
  var emp = requireAuth_(token);
  var datum = normalizeDateValue_(datumIso);
  if (!datum) throw new Error('Bitte ein Datum angeben.');
  var std = Number(String(stunden).replace(',', '.'));
  if (isNaN(std) || std <= 0) throw new Error('Bitte eine Stundenzahl größer als 0 angeben.');
  if (std > 24) throw new Error('Mehr als 24 Stunden pro Meldung sind nicht möglich.');
  var normArt = String(art).trim().toLowerCase() === OT_ART_MINUS ? OT_ART_MINUS : OT_ART_PLUS;

  var id = 'U' + Date.now() + '-' + Math.floor(Math.random() * 1000);
  var record = {
    ID: id,
    Email: String(emp.Email).toLowerCase(),
    Datum: datum,
    Stunden: Math.round(std * 100) / 100,
    Art: normArt,
    Status: STATUS_PENDING,
    Bestätiger: '',
    Erstellt: new Date(),
    Entschieden: '',
    Notiz: notiz ? String(notiz).slice(0, 500) : ''
  };
  appendRow_(SHEET_OVERTIME, OT_HEADERS, record);
  notifyAdminsNewOvertime_(emp, record);
  return { ok: true, id: id };
}

/** Eigene, noch offene Überstunden-Meldung zurückziehen. */
function apiCancelOvertime(token, id) {
  var emp = requireAuth_(token);
  var row = findOvertimeById_(id);
  if (!row) throw new Error('Meldung nicht gefunden.');
  if (String(row.Email).toLowerCase() !== String(emp.Email).toLowerCase()) {
    throw new Error('Das ist nicht deine Meldung.');
  }
  if (String(row.Status).toLowerCase() !== STATUS_PENDING) {
    throw new Error('Nur offene Meldungen können zurückgezogen werden.');
  }
  setCells_(SHEET_OVERTIME, row._row, { 'Status': STATUS_CANCELLED, 'Entschieden': new Date() });
  return { ok: true };
}

/** Admin bestätigt oder lehnt eine Überstunden-Meldung ab. */
function apiDecideOvertime(token, id, approve, note) {
  var admin = requireAdmin_(token);
  var row = findOvertimeById_(id);
  if (!row) throw new Error('Meldung nicht gefunden.');
  if (String(row.Status).toLowerCase() !== STATUS_PENDING) {
    throw new Error('Diese Meldung wurde bereits bearbeitet.');
  }
  var newStatus = approve ? STATUS_CONFIRMED : STATUS_REJECTED;
  setCells_(SHEET_OVERTIME, row._row, {
    'Status': newStatus,
    'Bestätiger': String(admin.Email).toLowerCase(),
    'Entschieden': new Date(),
    'Notiz': note ? String(note).slice(0, 500) : row.Notiz
  });
  var emp = findEmployeeByEmail_(row.Email);
  notifyEmployeeOvertimeDecision_(emp, findOvertimeById_(id), approve);
  return { ok: true, status: newStatus };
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

  var todayIso = normalizeDateValue_(new Date());
  var approved = requests
    .filter(function (r) {
      return String(r.Status).toLowerCase() === STATUS_APPROVED &&
        String(normalizeDateValue_(r.Bis)) >= String(todayIso);
    })
    .map(function (r) {
      var pr = publicRequest_(r);
      var emp = findEmployeeByEmail_(r.Email);
      pr.name = emp ? emp.Name : r.Email;
      pr.standort = emp ? emp.Standort : '';
      return pr;
    })
    .sort(byVonAsc_);

  var allOvertime = listOvertime_();
  var overtimePending = allOvertime
    .filter(function (r) { return String(r.Status).toLowerCase() === STATUS_PENDING; })
    .map(function (r) {
      var po = publicOvertime_(r);
      var emp = findEmployeeByEmail_(r.Email);
      po.name = emp ? emp.Name : r.Email;
      return po;
    })
    .sort(byDatumAsc_);

  var overtimeTeam = employees.map(function (emp) {
    var b = computeOvertimeBalance_(String(emp.Email).toLowerCase(), allOvertime);
    b.name = emp.Name;
    return b;
  });

  return {
    jahr: year, team: team, pending: pending, approved: approved,
    overtimePending: overtimePending, overtimeTeam: overtimeTeam
  };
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

/**
 * Admin storniert einen bereits genehmigten Urlaub. Die Tage werden damit
 * wieder dem Resturlaub gutgeschrieben und der Mitarbeiter wird informiert.
 */
function apiCancelApprovedRequest(token, id, note) {
  var admin = requireAdmin_(token);
  var req = findRequestById_(id);
  if (!req) throw new Error('Antrag nicht gefunden.');
  if (String(req.Status).toLowerCase() !== STATUS_APPROVED) {
    throw new Error('Nur genehmigter Urlaub kann storniert werden.');
  }
  setCells_(SHEET_REQUESTS, req._row, {
    'Status': STATUS_CANCELLED,
    'Genehmiger': String(admin.Email).toLowerCase(),
    'Entschieden': new Date(),
    'Notiz': note ? String(note).slice(0, 500) : req.Notiz
  });
  var emp = findEmployeeByEmail_(req.Email);
  notifyEmployeeCancellation_(emp, findRequestById_(id));
  return { ok: true, status: STATUS_CANCELLED };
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
function byDatumDesc_(a, b) { return String(b.datum).localeCompare(String(a.datum)); }
function byDatumAsc_(a, b) { return String(a.datum).localeCompare(String(b.datum)); }
