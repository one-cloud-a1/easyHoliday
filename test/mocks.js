/**
 * Nachbau der Google-Apps-Script-Dienste für lokale Node-Tests.
 * Bildet SpreadsheetApp (in-memory), Utilities, PropertiesService,
 * MailApp, ScriptApp und Logger ab – genug, um die Server-Logik zu fahren.
 */
'use strict';
const crypto = require('crypto');

function makeSheet(name) {
  const grid = []; // Array von Zeilen (Arrays)
  function ensure(r, c) {
    while (grid.length < r) grid.push([]);
    for (let i = 0; i < grid.length; i++) {
      while (grid[i].length < c) grid[i].push('');
    }
  }
  function lastRow() { return grid.length; }
  function lastCol() { return grid.reduce((m, row) => Math.max(m, row.length), 0); }

  function makeRange(row, col, numRows, numCols) {
    return {
      getValues() {
        const out = [];
        for (let r = 0; r < numRows; r++) {
          const line = [];
          for (let c = 0; c < numCols; c++) {
            const rr = grid[row - 1 + r];
            line.push(rr && rr[col - 1 + c] !== undefined ? rr[col - 1 + c] : '');
          }
          out.push(line);
        }
        return out;
      },
      setValues(values) {
        ensure(row + numRows - 1, col + numCols - 1);
        for (let r = 0; r < values.length; r++) {
          for (let c = 0; c < values[r].length; c++) {
            grid[row - 1 + r][col - 1 + c] = values[r][c];
          }
        }
        return this;
      },
      setValue(v) {
        ensure(row, col);
        grid[row - 1][col - 1] = v;
        return this;
      },
      setFontWeight() { return this; },
      clearContent() {
        for (let r = 0; r < numRows; r++) {
          for (let c = 0; c < numCols; c++) {
            if (grid[row - 1 + r]) grid[row - 1 + r][col - 1 + c] = '';
          }
        }
        return this;
      },
      getRow() { return row; }
    };
  }

  const sheet = {
    _grid: grid,
    _active: { row: 1 },
    getName() { return name; },
    getLastRow() { return lastRow(); },
    getLastColumn() { return lastCol(); },
    getDataRange() { return makeRange(1, 1, Math.max(lastRow(), 1), Math.max(lastCol(), 1)); },
    getRange(row, col, numRows, numCols) {
      return makeRange(row, col, numRows === undefined ? 1 : numRows, numCols === undefined ? 1 : numCols);
    },
    appendRow(arr) {
      ensure(lastRow() + 1, arr.length);
      const r = grid.length - 1;
      for (let c = 0; c < arr.length; c++) grid[r][c] = arr[c];
      return sheet;
    },
    setFrozenRows() { return sheet; },
    getActiveRange() { return makeRange(sheet._active.row, 1, 1, 1); }
  };
  return sheet;
}

function makeEnv() {
  const sheets = {};
  let activeSheetName = null;

  const SpreadsheetApp = {
    getActive() {
      return {
        getSheetByName(n) { return sheets[n] || null; },
        insertSheet(n) { sheets[n] = makeSheet(n); if (!activeSheetName) activeSheetName = n; return sheets[n]; },
        getActiveSheet() { return sheets[activeSheetName] || null; },
        getId() { return 'MAIN_SHEET_ID'; },
        getSpreadsheetTimeZone() { return 'Europe/Berlin'; },
        toast() {}
      };
    },
    getUi() {
      return {
        createMenu() { const m = { addItem() { return m; }, addSeparator() { return m; }, addToUi() {} }; return m; },
        alert() {}
      };
    }
  };

  const Utilities = {
    DigestAlgorithm: { SHA_256: 'SHA_256' },
    newBlob(str) {
      const buf = Buffer.from(String(str), 'utf8');
      const signed = Array.from(buf).map(b => (b > 127 ? b - 256 : b));
      return { getBytes() { return signed; } };
    },
    computeDigest(alg, bytes) {
      const buf = Buffer.from(bytes.map(b => b & 0xff));
      const hash = crypto.createHash('sha256').update(buf).digest();
      return Array.from(hash).map(b => (b > 127 ? b - 256 : b));
    },
    base64Encode(bytes) {
      return Buffer.from(bytes.map(b => b & 0xff)).toString('base64');
    },
    getUuid() { return crypto.randomUUID(); },
    formatDate(date, tz, fmt) {
      const p = n => ('0' + n).slice(-2);
      return date.getFullYear() + '-' + p(date.getMonth() + 1) + '-' + p(date.getDate()) +
        '_' + p(date.getHours()) + '-' + p(date.getMinutes()) + '-' + p(date.getSeconds());
    }
  };

  // --- DriveApp (in-memory) ---
  let seq = 0;
  function makeDriveFile(name, folder) {
    const created = new Date(Date.now() + (seq++));
    const f = {
      _folder: folder,
      getName() { return name; },
      getUrl() { return 'https://drive.example/' + encodeURIComponent(name); },
      getDateCreated() { return created; },
      setTrashed() { if (f._folder) { const i = f._folder._files.indexOf(f); if (i >= 0) f._folder._files.splice(i, 1); } return f; },
      makeCopy(copyName, destFolder) { const c = makeDriveFile(copyName, destFolder); destFolder._files.push(c); return c; }
    };
    return f;
  }
  function makeDriveFolder(name) {
    const files = [];
    return {
      _name: name, _files: files,
      getName() { return name; },
      getFiles() { let i = 0; return { hasNext() { return i < files.length; }, next() { return files[i++]; } }; }
    };
  }
  const driveFolders = {};
  const mainDriveFile = makeDriveFile('Urlaub', null);
  const DriveApp = {
    getFileById() { return mainDriveFile; },
    getFoldersByName(n) {
      const arr = driveFolders[n] ? [driveFolders[n]] : [];
      let i = 0;
      return { hasNext() { return i < arr.length; }, next() { return arr[i++]; } };
    },
    createFolder(n) { const fo = makeDriveFolder(n); driveFolders[n] = fo; return fo; }
  };

  const _props = {};
  const PropertiesService = {
    getScriptProperties() {
      return {
        getProperty(k) { return Object.prototype.hasOwnProperty.call(_props, k) ? _props[k] : null; },
        setProperty(k, v) { _props[k] = v; },
        deleteProperty(k) { delete _props[k]; },
        getProperties() { return Object.assign({}, _props); }
      };
    }
  };

  const sentMails = [];
  const MailApp = { sendEmail(to, subject, body) { sentMails.push({ to, subject, body }); } };

  const _triggers = [];
  const ScriptApp = {
    WeekDay: { MONDAY: 'MONDAY', TUESDAY: 'TUESDAY', WEDNESDAY: 'WEDNESDAY', THURSDAY: 'THURSDAY', FRIDAY: 'FRIDAY', SATURDAY: 'SATURDAY', SUNDAY: 'SUNDAY' },
    getService() { return { getUrl() { return 'https://example.test/exec'; } }; },
    getProjectTriggers() { return _triggers.slice(); },
    newTrigger(fn) {
      const builder = {
        timeBased() { return builder; },
        onMonthDay() { return builder; },
        onWeekDay() { return builder; },
        atHour() { return builder; },
        create() { _triggers.push({ getHandlerFunction() { return fn; } }); return {}; }
      };
      return builder;
    }
  };
  const Logger = { log() {} };

  return {
    SpreadsheetApp, Utilities, PropertiesService, MailApp, ScriptApp, DriveApp, Logger,
    console,
    __sheets: sheets,
    __setActiveSheet(name, row) { activeSheetName = name; if (sheets[name]) sheets[name]._active.row = row || 1; },
    __sentMails: sentMails,
    Date, Math, JSON, Object, Array, String, Number, isNaN, parseInt, parseFloat
  };
}

module.exports = { makeEnv };
