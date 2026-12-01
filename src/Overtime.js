/**
 * Überstunden: Mitarbeiter melden geleistete Stunden ('plus') oder beantragen
 * Abbau/Freizeitausgleich ('minus'). Beides muss die Verwaltung bestätigen.
 * Der Saldo zählt nur bestätigte Meldungen.
 */

function listOvertime_() {
  return readTable_(SHEET_OVERTIME).rows;
}

function listOvertimeForEmail_(email) {
  var target = String(email).trim().toLowerCase();
  return listOvertime_().filter(function (r) {
    return String(r.Email).trim().toLowerCase() === target;
  });
}

function findOvertimeById_(id) {
  var rows = listOvertime_();
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i].ID) === String(id)) return rows[i];
  }
  return null;
}

/** Vorzeichenbehaftete Stundenzahl einer Meldung: Abbau ('minus') zählt negativ. */
function signedHours_(row) {
  var std = Number(String(row.Stunden).toString().replace(',', '.')) || 0;
  var art = String(row.Art).trim().toLowerCase();
  return art === OT_ART_MINUS ? -Math.abs(std) : Math.abs(std);
}

/**
 * Überstunden-Saldo eines Mitarbeiters.
 * saldo    = Summe der bestätigten Meldungen (plus minus Abbau)
 * offenPlus / offenMinus = noch offene (unbestätigte) Meldungen
 */
function computeOvertimeBalance_(email, allOvertime) {
  var target = String(email).trim().toLowerCase();
  var saldo = 0, offenPlus = 0, offenMinus = 0;
  (allOvertime || []).forEach(function (r) {
    if (String(r.Email).trim().toLowerCase() !== target) return;
    var status = String(r.Status).trim().toLowerCase();
    var signed = signedHours_(r);
    if (status === STATUS_CONFIRMED) {
      saldo += signed;
    } else if (status === STATUS_PENDING) {
      if (signed >= 0) offenPlus += signed; else offenMinus += Math.abs(signed);
    }
  });
  return {
    email: target,
    saldo: round2_(saldo),
    offenPlus: round2_(offenPlus),
    offenMinus: round2_(offenMinus)
  };
}

function round2_(n) {
  return Math.round(n * 100) / 100;
}

function publicOvertime_(r) {
  return {
    id: String(r.ID),
    email: String(r.Email).toLowerCase(),
    datum: normalizeDateValue_(r.Datum),
    stunden: Math.abs(Number(String(r.Stunden).toString().replace(',', '.')) || 0),
    art: String(r.Art).trim().toLowerCase() === OT_ART_MINUS ? OT_ART_MINUS : OT_ART_PLUS,
    status: String(r.Status).trim().toLowerCase(),
    notiz: r.Notiz || ''
  };
}
