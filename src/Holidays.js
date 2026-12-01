/**
 * Feiertage für NRW und Rheinland-Pfalz.
 * Beide Länder haben denselben gesetzlichen Feiertagssatz, daher 'ALL'.
 * Heiligabend / Silvester sind KEINE gesetzlichen Feiertage und werden,
 * falls gewünscht, von Hand im Tab "Feiertage" mit Faktor 0,5 gepflegt.
 */

/** Ostersonntag nach der Gauß-/Butcher-Formel. Rückgabe: Date (lokal). */
function easterSunday_(year) {
  var a = year % 19;
  var b = Math.floor(year / 100);
  var c = year % 100;
  var d = Math.floor(b / 4);
  var e = b % 4;
  var f = Math.floor((b + 8) / 25);
  var g = Math.floor((b - f + 1) / 3);
  var h = (19 * a + b - d - g + 15) % 30;
  var i = Math.floor(c / 4);
  var k = c % 4;
  var l = (32 + 2 * e + 2 * i - h - k) % 7;
  var m = Math.floor((a + 11 * h + 22 * l) / 451);
  var month = Math.floor((h + l - 7 * m + 114) / 31); // 3 = März, 4 = April
  var day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(year, month - 1, day);
}

/** Hilfsfunktion: Datum + n Tage, als 'yyyy-mm-dd'. */
function addDaysIso_(date, n) {
  var d = new Date(date.getFullYear(), date.getMonth(), date.getDate() + n);
  return isoDate_(d);
}

/** Date -> 'yyyy-mm-dd' (lokale Felder, ohne Zeitzone-Verschiebung). */
function isoDate_(d) {
  var y = d.getFullYear();
  var m = ('0' + (d.getMonth() + 1)).slice(-2);
  var day = ('0' + d.getDate()).slice(-2);
  return y + '-' + m + '-' + day;
}

/**
 * Gesetzliche Feiertage für NRW/RLP eines Jahres.
 * Rückgabe: Array { Datum:'yyyy-mm-dd', Name, Standort:'ALL', Faktor:1 }
 */
function computeGermanHolidays_(year) {
  var easter = easterSunday_(year);
  var list = [
    { d: year + '-01-01', n: 'Neujahr' },
    { d: addDaysIso_(easter, -2), n: 'Karfreitag' },
    { d: addDaysIso_(easter, 1), n: 'Ostermontag' },
    { d: year + '-05-01', n: 'Tag der Arbeit' },
    { d: addDaysIso_(easter, 39), n: 'Christi Himmelfahrt' },
    { d: addDaysIso_(easter, 50), n: 'Pfingstmontag' },
    { d: addDaysIso_(easter, 60), n: 'Fronleichnam' },
    { d: year + '-10-03', n: 'Tag der Deutschen Einheit' },
    { d: year + '-11-01', n: 'Allerheiligen' },
    { d: year + '-12-25', n: '1. Weihnachtstag' },
    { d: year + '-12-26', n: '2. Weihnachtstag' }
  ];
  return list.map(function (h) {
    return { Datum: h.d, Name: h.n, Standort: STANDORT_ALL, Faktor: 1 };
  });
}

/**
 * Firmenfreie Tage (für alle Standorte frei): Heiligabend, Silvester und die
 * beweglichen Karnevalstage Weiberfastnacht und Rosenmontag.
 * Faktor 1 = ganztags frei (wird bei Urlaub nicht als Arbeitstag gezählt).
 */
function computeCompanyFreeDays_(year) {
  var easter = easterSunday_(year);
  return [
    { Datum: year + '-12-24', Name: 'Heiligabend', Standort: STANDORT_ALL, Faktor: 1 },
    { Datum: year + '-12-31', Name: 'Silvester', Standort: STANDORT_ALL, Faktor: 1 },
    { Datum: addDaysIso_(easter, -52), Name: 'Weiberfastnacht', Standort: STANDORT_ALL, Faktor: 1 },
    { Datum: addDaysIso_(easter, -48), Name: 'Rosenmontag', Standort: STANDORT_ALL, Faktor: 1 }
  ];
}

/** Alle automatisch befüllbaren freien Tage eines Jahres (gesetzlich + firmenfrei). */
function computeAllFreeDays_(year) {
  return computeGermanHolidays_(year).concat(computeCompanyFreeDays_(year));
}

/** Zahl robust lesen: akzeptiert 0.5 und 0,5, Zahl oder Text. Fallback bei Unsinn. */
function parseFactor_(value) {
  if (value === '' || value === null || value === undefined) return 1;
  if (typeof value === 'number') return isNaN(value) ? 1 : value;
  var n = Number(String(value).trim().replace(',', '.'));
  return isNaN(n) ? 1 : n;
}

/**
 * Baut aus dem Feiertags-Tab einen Index { 'yyyy-mm-dd': { NRW:faktor, RLP:faktor, ALL:faktor } }.
 * Nimmt den höchsten Faktor, falls mehrere Einträge auf denselben Tag fallen.
 */
function buildHolidayIndex_(holidayRows) {
  var index = {};
  (holidayRows || []).forEach(function (row) {
    var iso = normalizeDateValue_(row.Datum);
    if (!iso) return;
    var standort = String(row.Standort || STANDORT_ALL).trim().toUpperCase() || STANDORT_ALL;
    var faktor = parseFactor_(row.Faktor);
    if (!index[iso]) index[iso] = {};
    index[iso][standort] = Math.max(index[iso][standort] || 0, faktor);
  });
  return index;
}

/**
 * Mappt einen Standort auf das Bundesland für die Feiertagssuche.
 * Geschäftsnamen (Hoffnungsohr/Eifelohr) werden auf NRW/RLP abgebildet;
 * direkt eingetragene Bundesländer bleiben erhalten.
 */
function bundeslandFor_(standort) {
  var key = String(standort || '').trim().toLowerCase();
  if (STANDORT_TO_BUNDESLAND[key]) return STANDORT_TO_BUNDESLAND[key];
  return String(standort || STANDORT_ALL).trim().toUpperCase();
}

/** Feiertagsfaktor (0, 0.5, 1) für ein Datum und einen Standort. */
function holidayFactor_(index, iso, standort) {
  var entry = index[iso];
  if (!entry) return 0;
  var all = entry[STANDORT_ALL] || 0;
  var local = entry[bundeslandFor_(standort)] || 0;
  return Math.max(all, local);
}

/**
 * Akzeptiert Date-Objekte, 'yyyy-mm-dd'- oder 'dd.mm.yyyy'-Strings und
 * liefert immer 'yyyy-mm-dd' oder null.
 */
function normalizeDateValue_(value) {
  if (value === null || value === undefined || value === '') return null;
  if (Object.prototype.toString.call(value) === '[object Date]') {
    if (isNaN(value.getTime())) return null;
    return isoDate_(value);
  }
  var s = String(value).trim();
  var mIso = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (mIso) {
    return mIso[1] + '-' + ('0' + mIso[2]).slice(-2) + '-' + ('0' + mIso[3]).slice(-2);
  }
  var mDe = s.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})/);
  if (mDe) {
    return mDe[3] + '-' + ('0' + mDe[2]).slice(-2) + '-' + ('0' + mDe[1]).slice(-2);
  }
  return null;
}
