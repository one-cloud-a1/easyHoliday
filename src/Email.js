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
