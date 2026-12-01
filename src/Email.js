/**
 * E-Mail-Benachrichtigungen. Laufen unter dem Firmenkonto (dem Konto,
 * das die Web-App bereitstellt). Es werden nur Zeiträume genannt,
 * niemals Gründe.
 */

function adminEmails_() {
  return listEmployees_()
    .filter(function (e) { return String(e.Rolle).toLowerCase() === ROLE_ADMIN; })
    .map(function (e) { return String(e.Email).trim(); })
    .filter(function (x) { return x; });
}

function appUrl_() {
  try { return ScriptApp.getService().getUrl() || ''; } catch (e) { return ''; }
}

/** Benachrichtigt die Verwaltung über einen neuen Antrag. */
function notifyAdminsNewRequest_(employee, req) {
  var recipients = adminEmails_();
  if (recipients.length === 0) return;
  var halb = [];
  if (isBoolish_(req.HalberStart)) halb.push('Start halber Tag');
  if (isBoolish_(req.HalberEnde)) halb.push('Ende halber Tag');
  var subject = 'Neuer Urlaubsantrag: ' + employee.Name;
  var lines = [
    'Es liegt ein neuer Urlaubsantrag vor.',
    '',
    'Mitarbeiter: ' + employee.Name + ' (' + employee.Standort + ')',
    'Zeitraum: ' + formatDe_(req.Von) + ' bis ' + formatDe_(req.Bis),
    'Tage: ' + req.Tage + (halb.length ? ' (' + halb.join(', ') + ')' : ''),
    req.Notiz ? 'Notiz: ' + req.Notiz : null,
    '',
    appUrl_() ? 'Zum Genehmigen: ' + appUrl_() : 'Bitte im Urlaubstool genehmigen.'
  ].filter(function (x) { return x !== null; });
  sendMail_(recipients.join(','), subject, lines.join('\n'));
}

/** Benachrichtigt den Mitarbeiter über die Entscheidung. */
function notifyEmployeeDecision_(employee, req, approved) {
  if (!employee || !employee.Email) return;
  var subject = 'Urlaubsantrag ' + (approved ? 'genehmigt' : 'abgelehnt');
  var lines = [
    'Hallo ' + (employee.Name || '') + ',',
    '',
    'dein Urlaubsantrag für ' + formatDe_(req.Von) + ' bis ' + formatDe_(req.Bis) +
      ' wurde ' + (approved ? 'genehmigt' : 'abgelehnt') + '.',
    req.Notiz ? 'Anmerkung: ' + req.Notiz : null,
    '',
    appUrl_() ? appUrl_() : ''
  ].filter(function (x) { return x !== null; });
  sendMail_(String(employee.Email).trim(), subject, lines.join('\n'));
}

/** Benachrichtigt die Verwaltung über eine neue Überstunden-Meldung. */
function notifyAdminsNewOvertime_(employee, row) {
  var recipients = adminEmails_();
  if (recipients.length === 0) return;
  var istAbbau = String(row.Art).toLowerCase() === OT_ART_MINUS;
  var subject = 'Überstunden ' + (istAbbau ? '– Abbau beantragt' : 'gemeldet') + ': ' + employee.Name;
  var lines = [
    istAbbau ? 'Es liegt ein Antrag auf Überstundenabbau vor.' : 'Es wurden Überstunden gemeldet.',
    '',
    'Mitarbeiter: ' + employee.Name,
    'Datum: ' + formatDe_(row.Datum),
    'Stunden: ' + row.Stunden + (istAbbau ? ' (Abbau)' : ' (geleistet)'),
    row.Notiz ? 'Notiz: ' + row.Notiz : null,
    '',
    appUrl_() ? 'Zum Bestätigen: ' + appUrl_() : 'Bitte im Urlaubstool bestätigen.'
  ].filter(function (x) { return x !== null; });
  sendMail_(recipients.join(','), subject, lines.join('\n'));
}

/** Benachrichtigt den Mitarbeiter über die Entscheidung zu seiner Überstunden-Meldung. */
function notifyEmployeeOvertimeDecision_(employee, row, approved) {
  if (!employee || !employee.Email) return;
  var istAbbau = String(row.Art).toLowerCase() === OT_ART_MINUS;
  var was = istAbbau ? 'Überstundenabbau' : 'Überstunden-Meldung';
  var subject = was + ' ' + (approved ? 'bestätigt' : 'abgelehnt');
  var lines = [
    'Hallo ' + (employee.Name || '') + ',',
    '',
    'deine ' + was + ' vom ' + formatDe_(row.Datum) + ' über ' + row.Stunden +
      ' Stunden wurde ' + (approved ? 'bestätigt' : 'abgelehnt') + '.',
    row.Notiz ? 'Anmerkung: ' + row.Notiz : null,
    '',
    appUrl_() ? appUrl_() : ''
  ].filter(function (x) { return x !== null; });
  sendMail_(String(employee.Email).trim(), subject, lines.join('\n'));
}

function sendMail_(to, subject, body) {
  try {
    MailApp.sendEmail(to, subject, body);
  } catch (e) {
    Logger.log('E-Mail fehlgeschlagen: ' + e);
  }
}

function formatDe_(value) {
  var iso = normalizeDateValue_(value);
  if (!iso) return String(value);
  var m = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? m[3] + '.' + m[2] + '.' + m[1] : iso;
}
