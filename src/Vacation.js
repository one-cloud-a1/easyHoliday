/**
 * Urlaubsberechnung: Arbeitstage zwischen zwei Daten unter Berücksichtigung
 * von Teilzeit-Arbeitstagen, Feiertagen, halben Tagen und Jahreswechsel.
 */

/** 'Mo,Di,Mi,Do,Fr' -> Set der Wochentagsindizes {1,2,3,4,5}. */
function parseWorkdays_(spec) {
  var text = String(spec || DEFAULT_WORKDAYS).trim();
  if (!text) text = DEFAULT_WORKDAYS;
  var set = {};
  text.split(/[,\s;]+/).forEach(function (token) {
    var key = token.trim();
    if (!key) return;
    for (var i = 0; i < WEEKDAY_KEYS.length; i++) {
      if (WEEKDAY_KEYS[i].toLowerCase() === key.toLowerCase()) set[i] = true;
    }
  });
  // Falls nichts erkannt wurde, Vollzeit Mo–Fr annehmen.
  if (Object.keys(set).length === 0) return { 1: true, 2: true, 3: true, 4: true, 5: true };
  return set;
}

/** Date aus 'yyyy-mm-dd'. */
function dateFromIso_(iso) {
  var m = String(iso).match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (!m) throw new Error('Ungültiges Datum: ' + iso);
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

function isBoolish_(value) {
  if (value === true) return true;
  var s = String(value).trim().toLowerCase();
  return s === 'ja' || s === 'true' || s === '1' || s === 'x';
}

/**
 * Berechnet die verbrauchten Urlaubstage eines Zeitraums.
 * @param employee  Mitarbeiterzeile (Standort, Arbeitstage)
 * @param vonIso    'yyyy-mm-dd'
 * @param bisIso    'yyyy-mm-dd'
 * @param halberStart  erster Arbeitstag zählt nur 0,5
 * @param halberEnde   letzter Arbeitstag zählt nur 0,5
 * @param holidayIndex Index aus buildHolidayIndex_
 * @returns { total, byYear: { 2026: 3, 2027: 2 } }
 */
function computeRequestDays_(employee, vonIso, bisIso, halberStart, halberEnde, holidayIndex) {
  var von = dateFromIso_(vonIso);
  var bis = dateFromIso_(bisIso);
  if (bis < von) throw new Error('Das Enddatum liegt vor dem Startdatum.');

  var workdays = parseWorkdays_(employee.Arbeitstage);
  var standort = employee.Standort || STANDORT_ALL;

  var entries = []; // { iso, year, value }
  var cursor = new Date(von.getFullYear(), von.getMonth(), von.getDate());
  var guard = 0;
  while (cursor <= bis) {
    if (++guard > 3660) throw new Error('Zeitraum zu groß.');
    var dow = cursor.getDay();
    if (workdays[dow]) {
      var iso = isoDate_(cursor);
      var value = 1 - holidayFactor_(holidayIndex, iso, standort);
      if (value > 0) {
        entries.push({ iso: iso, year: cursor.getFullYear(), value: value });
      }
    }
    cursor = new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate() + 1);
  }

  if (entries.length > 0 && isBoolish_(halberStart)) {
    entries[0].value = Math.max(0, entries[0].value - 0.5);
  }
  if (entries.length > 0 && isBoolish_(halberEnde)) {
    var last = entries[entries.length - 1];
    last.value = Math.max(0, last.value - 0.5);
  }

  var total = 0;
  var byYear = {};
  entries.forEach(function (e) {
    total += e.value;
    byYear[e.year] = (byYear[e.year] || 0) + e.value;
  });
  total = round1_(total);
  Object.keys(byYear).forEach(function (y) { byYear[y] = round1_(byYear[y]); });
  return { total: total, byYear: byYear };
}

function round1_(n) {
  return Math.round(n * 10) / 10;
}

/**
 * Saldo eines Mitarbeiters für ein Jahr.
 * Resturlaub = Anspruch + Übertrag - genehmigte Tage (des Jahres).
 * Offene (beantragte) Tage werden separat ausgewiesen.
 */
function computeBalance_(employee, year, allRequests, holidayIndex) {
  var anspruch = Number(employee.Urlaubsanspruch) || 0;
  var uebertrag = Number(employee.Übertrag) || 0;
  var email = String(employee.Email).toLowerCase();

  var genehmigt = 0;
  var offen = 0;
  (allRequests || []).forEach(function (r) {
    if (String(r.Email).toLowerCase() !== email) return;
    var status = String(r.Status).toLowerCase();
    if (status !== STATUS_APPROVED && status !== STATUS_PENDING) return;
    var vonIso = normalizeDateValue_(r.Von);
    var bisIso = normalizeDateValue_(r.Bis);
    if (!vonIso || !bisIso) return;
    var days;
    try {
      days = computeRequestDays_(employee, vonIso, bisIso, r.HalberStart, r.HalberEnde, holidayIndex);
    } catch (e) { return; }
    var forYear = days.byYear[year] || 0;
    if (status === STATUS_APPROVED) genehmigt += forYear;
    else offen += forYear;
  });

  genehmigt = round1_(genehmigt);
  offen = round1_(offen);
  var closure = Number(COMPANY_CLOSURE_DEDUCTION) || 0;
  var resturlaub = round1_(anspruch + uebertrag - genehmigt - closure);
  var verfuegbar = round1_(resturlaub - offen);

  return {
    email: email,
    name: employee.Name,
    standort: employee.Standort,
    jahr: year,
    anspruch: anspruch,
    uebertrag: uebertrag,
    genehmigt: genehmigt,
    offen: offen,
    betriebsschliessung: closure,
    resturlaub: resturlaub,
    verfuegbar: verfuegbar
  };
}

/**
 * Vergleichsschlüssel eines Standorts für die Kollegen-Sperre.
 * Gruppiert übers Bundesland, damit z. B. "NRW" und "Hoffnungsohr" als
 * derselbe Standort gelten. Leerer Standort bleibt eine eigene Gruppe.
 */
function standortKey_(standort) {
  if (!String(standort || '').trim()) return '';
  return bundeslandFor_(standort);
}

/**
 * Prüft standortbezogen, ob im Zeitraum bereits ein KOLLEGE desselben Standorts
 * einen aktiven (offenen oder genehmigten) Urlaub hat. Es darf immer nur eine
 * Person je Standort gleichzeitig im Urlaub sein.
 */
function hasColleagueOverlap_(employee, vonIso, bisIso, existingRequests, allEmployees, ignoreId) {
  var myEmail = String(employee.Email).toLowerCase();
  var myStandort = standortKey_(employee.Standort);

  // E-Mails der Kollegen am selben Standort (ohne die Person selbst).
  var colleagues = {};
  (allEmployees || []).forEach(function (e) {
    if (!e.Email) return;
    var email = String(e.Email).toLowerCase();
    if (email === myEmail) return;
    if (standortKey_(e.Standort) === myStandort) colleagues[email] = true;
  });

  var von = dateFromIso_(vonIso).getTime();
  var bis = dateFromIso_(bisIso).getTime();

  return (existingRequests || []).some(function (r) {
    var email = String(r.Email).toLowerCase();
    if (!colleagues[email]) return false;
    if (ignoreId && String(r.ID) === String(ignoreId)) return false;
    var status = String(r.Status).toLowerCase();
    if (status === STATUS_REJECTED || status === STATUS_CANCELLED) return false;
    var rVon = normalizeDateValue_(r.Von), rBis = normalizeDateValue_(r.Bis);
    if (!rVon || !rBis) return false;
    var a = dateFromIso_(rVon).getTime();
    var b = dateFromIso_(rBis).getTime();
    return von <= b && a <= bis;
  });
}

/** Prüft, ob sich ein neuer Zeitraum mit bestehenden aktiven Anträgen überschneidet. */
function hasOverlap_(email, vonIso, bisIso, existingRequests, ignoreId) {
  var von = dateFromIso_(vonIso).getTime();
  var bis = dateFromIso_(bisIso).getTime();
  var target = String(email).toLowerCase();
  return (existingRequests || []).some(function (r) {
    if (String(r.Email).toLowerCase() !== target) return false;
    if (ignoreId && String(r.ID) === String(ignoreId)) return false;
    var status = String(r.Status).toLowerCase();
    if (status === STATUS_REJECTED || status === STATUS_CANCELLED) return false;
    var rVon = normalizeDateValue_(r.Von), rBis = normalizeDateValue_(r.Bis);
    if (!rVon || !rBis) return false;
    var a = dateFromIso_(rVon).getTime();
    var b = dateFromIso_(rBis).getTime();
    return von <= b && a <= bis;
  });
}
