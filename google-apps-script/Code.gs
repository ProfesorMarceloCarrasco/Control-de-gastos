/**
 * Mis Cuentas — Google Apps Script
 * Guarda cuentas y movimientos en la Google Sheet a la que está vinculado este script.
 * Hojas: "Cuentas" y "Movimientos" (se crean solas la primera vez).
 */

var SHEET_ACCOUNTS = 'Cuentas';
var SHEET_MOVES = 'Movimientos';
var ACC_HEADERS = ['id', 'nombre', 'tipo', 'creada'];
var MOVE_HEADERS = ['id', 'fecha', 'cuentaId', 'cuenta', 'tipo', 'monto', 'categoria', 'nota', 'registrado'];

function doGet() {
  return HtmlService.createHtmlOutputFromFile('Index')
    .setTitle('Mis Cuentas')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1')
    // Permite insertar la página dentro de Google Sites.
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

// ---------- Utilidades de hojas ----------

function sheet_(name, headers) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    sh.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold');
    sh.setFrozenRows(1);
    // Columnas de texto para que Sheets no convierta fechas ni ids.
    sh.getRange('A:B').setNumberFormat('@');
  }
  return sh;
}

function rows_(sh) {
  var last = sh.getLastRow();
  if (last < 2) return [];
  return sh.getRange(2, 1, last - 1, sh.getLastColumn()).getValues();
}

function fmtDate_(v) {
  if (v instanceof Date) {
    return Utilities.formatDate(v, Session.getScriptTimeZone(), 'yyyy-MM-dd');
  }
  return String(v);
}

function newId_() {
  return Utilities.getUuid().slice(0, 8);
}

function withLock_(fn) {
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    return fn();
  } finally {
    lock.releaseLock();
  }
}

function findRow_(sh, id) {
  var data = rows_(sh);
  for (var i = 0; i < data.length; i++) {
    if (String(data[i][0]) === String(id)) return i + 2;
  }
  return -1;
}

// ---------- API usada por la página ----------

function getData() {
  var accounts = rows_(sheet_(SHEET_ACCOUNTS, ACC_HEADERS)).map(function (r) {
    return { id: String(r[0]), name: String(r[1]), kind: r[2] === 'deuda' ? 'deuda' : 'dinero' };
  });
  var moves = rows_(sheet_(SHEET_MOVES, MOVE_HEADERS)).map(function (r) {
    return {
      id: String(r[0]),
      date: fmtDate_(r[1]),
      accountId: String(r[2]),
      type: r[4] === 'menos' ? 'menos' : 'mas',
      amount: Math.round(Number(r[5]) || 0),
      category: String(r[6] || ''),
      note: String(r[7] || '')
    };
  });
  return { accounts: accounts, moves: moves };
}

function addAccount(name, kind) {
  name = String(name || '').trim().slice(0, 40);
  if (!name) throw new Error('Escribe un nombre para la cuenta.');
  kind = kind === 'deuda' ? 'deuda' : 'dinero';
  return withLock_(function () {
    sheet_(SHEET_ACCOUNTS, ACC_HEADERS).appendRow([newId_(), name, kind, new Date()]);
    return getData();
  });
}

function deleteAccount(id) {
  return withLock_(function () {
    var acc = sheet_(SHEET_ACCOUNTS, ACC_HEADERS);
    var row = findRow_(acc, id);
    if (row > 0) acc.deleteRow(row);
    // Borra también sus movimientos (de abajo hacia arriba).
    var mv = sheet_(SHEET_MOVES, MOVE_HEADERS);
    var data = rows_(mv);
    for (var i = data.length - 1; i >= 0; i--) {
      if (String(data[i][2]) === String(id)) mv.deleteRow(i + 2);
    }
    return getData();
  });
}

function addMove(m) {
  var amount = Math.round(Number(m && m.amount));
  if (!(amount > 0)) throw new Error('El monto debe ser mayor que cero.');
  var date = /^\d{4}-\d{2}-\d{2}$/.test(m.date) ? m.date
    : Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd');
  return withLock_(function () {
    var accRow = findRow_(sheet_(SHEET_ACCOUNTS, ACC_HEADERS), m.accountId);
    if (accRow < 0) throw new Error('La cuenta no existe.');
    var accName = sheet_(SHEET_ACCOUNTS, ACC_HEADERS).getRange(accRow, 2).getValue();
    sheet_(SHEET_MOVES, MOVE_HEADERS).appendRow([
      newId_(), date, String(m.accountId), accName,
      m.type === 'menos' ? 'menos' : 'mas', amount,
      String(m.category || '').trim().slice(0, 40),
      String(m.note || '').trim().slice(0, 120),
      new Date()
    ]);
    return getData();
  });
}

function deleteMove(id) {
  return withLock_(function () {
    var mv = sheet_(SHEET_MOVES, MOVE_HEADERS);
    var row = findRow_(mv, id);
    if (row > 0) mv.deleteRow(row);
    return getData();
  });
}
