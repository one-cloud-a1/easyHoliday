/**
 * Authentifizierung: Passwort-Hashing, Sitzungen (Tokens) und Login.
 * Mitarbeiter melden sich mit E-Mail + eigenem Passwort an – ohne Google-Konto.
 */

// --- Passwort-Hashing ----------------------------------------------------

function randomSalt_() {
  var bytes = [];
  for (var i = 0; i < 16; i++) {
    bytes.push(Math.floor(Math.random() * 256) - 128);
  }
  return Utilities.base64Encode(bytes);
}

/**
 * Iteriertes SHA-256 mit Salt. Rückgabe base64.
 * Langsam genug, um Offline-Brute-Force spürbar zu bremsen.
 */
function hashPassword_(password, salt, iterations) {
  iterations = iterations || PW_ITERATIONS;
  var bytes = Utilities.newBlob(String(salt) + String(password)).getBytes();
  for (var i = 0; i < iterations; i++) {
    bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, bytes);
  }
  return Utilities.base64Encode(bytes);
}

/** Zeitkonstanter Vergleich zweier Strings. */
function constantTimeEquals_(a, b) {
  a = String(a); b = String(b);
  if (a.length !== b.length) return false;
  var diff = 0;
  for (var i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

/**
 * Zu speichernder Hash im Format "<iterationen>$<base64>". So kann die
 * Rundenzahl später geändert werden, ohne bestehende Passwörter zu brechen.
 */
function storedHash_(password, salt) {
  return PW_ITERATIONS + '$' + hashPassword_(password, salt, PW_ITERATIONS);
}

/**
 * Prüft ein Passwort gegen einen gespeicherten Hash.
 * Neue Hashes tragen ihre Rundenzahl als Präfix; alte (ohne '$') werden mit
 * der früheren Rundenzahl (PW_LEGACY_ITERATIONS) geprüft.
 */
function verifyPassword_(password, salt, expectedHash) {
  if (!salt || !expectedHash) return false;
  var stored = String(expectedHash);
  var iters = PW_LEGACY_ITERATIONS;
  var hash = stored;
  var sep = stored.indexOf('$');
  if (sep > 0) {
    iters = parseInt(stored.slice(0, sep), 10) || PW_LEGACY_ITERATIONS;
    hash = stored.slice(sep + 1);
  }
  return constantTimeEquals_(hashPassword_(password, salt, iters), hash);
}

function validatePasswordStrength_(password) {
  if (!password || String(password).length < MIN_PASSWORD_LENGTH) {
    throw new Error('Das Passwort muss mindestens ' + MIN_PASSWORD_LENGTH + ' Zeichen lang sein.');
  }
}

// --- Sitzungen -----------------------------------------------------------

function props_() {
  return PropertiesService.getScriptProperties();
}

function nowSeconds_() {
  return Math.floor(Date.now() / 1000);
}

function createSession_(email) {
  var token = Utilities.getUuid() + '-' + Utilities.getUuid();
  var payload = JSON.stringify({ email: String(email).toLowerCase(), exp: nowSeconds_() + SESSION_TTL_SECONDS });
  props_().setProperty(SESSION_PREFIX + token, payload);
  return token;
}

/** Gibt die zu einem Token gehörende, aktive Mitarbeiterzeile zurück oder wirft. */
function requireAuth_(token) {
  if (!token) throw new Error('Nicht angemeldet.');
  var raw = props_().getProperty(SESSION_PREFIX + token);
  if (!raw) throw new Error('Sitzung ungültig. Bitte neu anmelden.');
  var data;
  try { data = JSON.parse(raw); } catch (e) { data = null; }
  if (!data || data.exp < nowSeconds_()) {
    props_().deleteProperty(SESSION_PREFIX + token);
    throw new Error('Sitzung abgelaufen. Bitte neu anmelden.');
  }
  var emp = findEmployeeByEmail_(data.email);
  if (!emp) throw new Error('Benutzer nicht gefunden.');
  if (String(emp.Aktiv).toLowerCase() === 'nein' || emp.Aktiv === false) {
    throw new Error('Dieser Zugang ist deaktiviert.');
  }
  return emp;
}

function requireAdmin_(token) {
  var emp = requireAuth_(token);
  if (String(emp.Rolle).toLowerCase() !== ROLE_ADMIN) {
    throw new Error('Nur für die Verwaltung.');
  }
  return emp;
}

function destroySession_(token) {
  if (token) props_().deleteProperty(SESSION_PREFIX + token);
}

/** Entfernt abgelaufene Sitzungen (per Zeit-Trigger aufrufbar). */
function cleanupSessions_() {
  var all = props_().getProperties();
  var now = nowSeconds_();
  Object.keys(all).forEach(function (key) {
    if (key.indexOf(SESSION_PREFIX) !== 0) return;
    try {
      var data = JSON.parse(all[key]);
      if (!data || data.exp < now) props_().deleteProperty(key);
    } catch (e) {
      props_().deleteProperty(key);
    }
  });
}

// --- Login / Passwort setzen --------------------------------------------

function doLogin_(email, password) {
  var emp = findEmployeeByEmail_(email);
  // Immer hashen, um Timing-Unterschiede zwischen "User existiert / nicht" zu dämpfen.
  var ok = emp
    ? verifyPassword_(password, emp.Salt, emp.PasswortHash)
    : hashPassword_(password, 'dummy-salt') && false;
  if (!emp || !ok) {
    throw new Error('E-Mail oder Passwort ist falsch.');
  }
  if (String(emp.Aktiv).toLowerCase() === 'nein' || emp.Aktiv === false) {
    throw new Error('Dieser Zugang ist deaktiviert.');
  }
  var mustChange = String(emp.PasswortWechseln).toLowerCase() === 'ja' || emp.PasswortWechseln === true;
  var token = createSession_(emp.Email.toLowerCase());
  return {
    token: token,
    mustChange: mustChange,
    user: publicUser_(emp)
  };
}

function doSetPassword_(token, oldPassword, newPassword) {
  var emp = requireAuth_(token);
  // Beim erzwungenen Erstwechsel ist das "alte" Passwort das Startpasswort.
  if (!verifyPassword_(oldPassword, emp.Salt, emp.PasswortHash)) {
    throw new Error('Das bisherige Passwort ist falsch.');
  }
  validatePasswordStrength_(newPassword);
  if (verifyPassword_(newPassword, emp.Salt, emp.PasswortHash)) {
    throw new Error('Bitte wähle ein anderes als das bisherige Passwort.');
  }
  var salt = randomSalt_();
  var hash = storedHash_(newPassword, salt);
  setCells_(SHEET_EMPLOYEES, emp._row, {
    'Salt': salt, 'PasswortHash': hash, 'PasswortWechseln': 'nein'
  });
  return { ok: true };
}

/** Nur die für den Client unbedenklichen Felder. */
function publicUser_(emp) {
  return {
    email: String(emp.Email).toLowerCase(),
    name: emp.Name,
    standort: emp.Standort,
    rolle: String(emp.Rolle).toLowerCase()
  };
}
