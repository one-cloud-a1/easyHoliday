/**
 * E-Mail-Benachrichtigungen als schlichtes, sauberes HTML.
 * Versand läuft unter dem Firmenkonto (dem Konto, das die Web-App ausführt).
 * Absender wird – falls als Alias verifiziert – auf MAIL_FROM gesetzt.
 * Es werden nur Zeiträume genannt, niemals Gründe.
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
  var lines = [
    'Es liegt ein neuer Urlaubsantrag vor.',
    'Mitarbeiter: ' + employee.Name + ' (' + employee.Standort + ')',
    'Zeitraum: ' + formatDe_(req.Von) + ' bis ' + formatDe_(req.Bis),
    'Tage: ' + req.Tage + (halb.length ? ' (' + halb.join(', ') + ')' : '')
  ];
  if (req.Notiz) lines.push('Notiz: ' + req.Notiz);
  var b = currentBalance_(employee);
  lines.push('Resturlaub ' + b.jahr + ': ' + nd_(b.resturlaub) + ' Tage' +
    (b.offen ? ' · offen (inkl. dieses Antrags): ' + nd_(b.offen) : '') + '.');
  composeAndSend_(recipients.join(','), 'Neuer Urlaubsantrag: ' + employee.Name,
    'Neuer Urlaubsantrag', lines, appUrl_(), 'Antrag ansehen');
}

/** Benachrichtigt den Mitarbeiter über die Entscheidung. */
function notifyEmployeeDecision_(employee, req, approved) {
  if (!employee || !employee.Email) return;
  var lines = [
    'Hallo ' + (employee.Name || '') + ',',
    'dein Urlaubsantrag für ' + formatDe_(req.Von) + ' bis ' + formatDe_(req.Bis) +
      ' wurde ' + (approved ? 'genehmigt' : 'abgelehnt') + '.'
  ];
  if (req.Notiz) lines.push('Anmerkung: ' + req.Notiz);
  var b = currentBalance_(employee);
  lines.push('Dein Resturlaub ' + b.jahr + ': ' + nd_(b.resturlaub) + ' Tage' +
    (b.offen ? ' · noch offen: ' + nd_(b.offen) + ' Tage' : '') + '.');
  composeAndSend_(String(employee.Email).trim(), 'Urlaubsantrag ' + (approved ? 'genehmigt' : 'abgelehnt'),
    'Urlaubsantrag ' + (approved ? 'genehmigt' : 'abgelehnt'), lines, appUrl_(), 'Zum Urlaubstool');
}

/** Benachrichtigt den Mitarbeiter, dass ein genehmigter Urlaub storniert wurde. */
function notifyEmployeeCancellation_(employee, req) {
  if (!employee || !employee.Email) return;
  var lines = [
    'Hallo ' + (employee.Name || '') + ',',
    'dein bereits genehmigter Urlaub für ' + formatDe_(req.Von) + ' bis ' + formatDe_(req.Bis) +
      ' wurde von der Verwaltung storniert. Die Tage stehen dir wieder zur Verfügung.'
  ];
  if (req.Notiz) lines.push('Anmerkung: ' + req.Notiz);
  var b = currentBalance_(employee);
  lines.push('Dein Resturlaub ' + b.jahr + ': ' + nd_(b.resturlaub) + ' Tage.');
  composeAndSend_(String(employee.Email).trim(), 'Urlaub storniert',
    'Urlaub storniert', lines, appUrl_(), 'Zum Urlaubstool');
}

/** Benachrichtigt die Verwaltung über eine neue Überstunden-Meldung. */
function notifyAdminsNewOvertime_(employee, row) {
  var recipients = adminEmails_();
  if (recipients.length === 0) return;
  var istAbbau = String(row.Art).toLowerCase() === OT_ART_MINUS;
  var lines = [
    istAbbau ? 'Es liegt ein Antrag auf Überstundenabbau vor.' : 'Es wurden Überstunden gemeldet.',
    'Mitarbeiter: ' + employee.Name,
    'Datum: ' + formatDe_(row.Datum),
    'Stunden: ' + row.Stunden + (istAbbau ? ' (Abbau)' : ' (geleistet)')
  ];
  if (row.Notiz) lines.push('Notiz: ' + row.Notiz);
  composeAndSend_(recipients.join(','),
    'Überstunden ' + (istAbbau ? '– Abbau beantragt' : 'gemeldet') + ': ' + employee.Name,
    'Überstunden ' + (istAbbau ? '– Abbau beantragt' : 'gemeldet'), lines, appUrl_(), 'Meldung ansehen');
}

/** Benachrichtigt den Mitarbeiter über die Entscheidung zu seiner Überstunden-Meldung. */
function notifyEmployeeOvertimeDecision_(employee, row, approved) {
  if (!employee || !employee.Email) return;
  var istAbbau = String(row.Art).toLowerCase() === OT_ART_MINUS;
  var was = istAbbau ? 'Überstundenabbau' : 'Überstunden-Meldung';
  var lines = [
    'Hallo ' + (employee.Name || '') + ',',
    'deine ' + was + ' vom ' + formatDe_(row.Datum) + ' über ' + row.Stunden +
      ' Stunden wurde ' + (approved ? 'bestätigt' : 'abgelehnt') + '.'
  ];
  if (row.Notiz) lines.push('Anmerkung: ' + row.Notiz);
  composeAndSend_(String(employee.Email).trim(), was + ' ' + (approved ? 'bestätigt' : 'abgelehnt'),
    was + ' ' + (approved ? 'bestätigt' : 'abgelehnt'), lines, appUrl_(), 'Zum Urlaubstool');
}

// --- Versand & Vorlage ---------------------------------------------------

/** Baut Text- und HTML-Fassung und verschickt die Mail. */
function composeAndSend_(to, subject, headline, lines, url, buttonLabel) {
  var text = lines.join('\n') + (url ? '\n\n' + url : '');
  var html = mailHtml_(headline, lines, url, buttonLabel);
  sendMail_(to, subject, text, html);
}

/** Schlichte, in allen Mail-Clients robuste HTML-Vorlage (Inline-Styles). */
function mailHtml_(headline, lines, url, buttonLabel) {
  var body = lines.map(function (l) {
    return '<p style="margin:0 0 12px;">' + escapeHtml_(l) + '</p>';
  }).join('');
  var button = url
    ? '<p style="margin:22px 0 0;"><a href="' + escapeHtml_(url) + '" ' +
      'style="background:#2563eb;color:#ffffff;text-decoration:none;padding:11px 20px;' +
      'border-radius:8px;display:inline-block;font-weight:600;">' +
      escapeHtml_(buttonLabel || 'Zum Urlaubstool') + '</a></p>'
    : '';
  return '' +
    '<div style="background:#f4f6f8;padding:24px;">' +
    '<div style="font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;max-width:520px;' +
    'margin:0 auto;color:#1f2933;line-height:1.55;">' +
    '<div style="background:#2563eb;color:#ffffff;padding:16px 22px;border-radius:12px 12px 0 0;' +
    'font-size:18px;font-weight:600;">' + escapeHtml_(headline) + '</div>' +
    '<div style="background:#ffffff;border:1px solid #e2e8f0;border-top:none;' +
    'border-radius:0 0 12px 12px;padding:22px;">' + body + button + '</div>' +
    '<p style="color:#94a3b8;font-size:12px;margin:14px 2px 0;">' +
    'Automatische Nachricht vom Urlaubstool · bitte nicht direkt auf diese E-Mail antworten.</p>' +
    '</div></div>';
}

function escapeHtml_(s) {
  return String(s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Verschickt die Mail über das ausführende Firmenkonto, mit Anzeigename
 * MAIL_NAME und Antwortadresse MAIL_FROM (office@aku1.de).
 */
function sendMail_(to, subject, textBody, htmlBody) {
  var opts = { name: MAIL_NAME, replyTo: MAIL_FROM };
  if (htmlBody) opts.htmlBody = htmlBody;
  try {
    MailApp.sendEmail(to, subject, textBody, opts);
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

/** Aktueller Jahressaldo eines Mitarbeiters (für die Resturlaub-Zeile in Mails). */
function currentBalance_(employee) {
  var year = new Date().getFullYear();
  var idx = buildHolidayIndex_(listHolidays_());
  return computeBalance_(employee, year, listRequests_(), idx);
}

/** Zahl mit deutschem Dezimalkomma (max. 1 Nachkommastelle). */
function nd_(n) {
  return String(Math.round((Number(n) || 0) * 10) / 10).replace('.', ',');
}
