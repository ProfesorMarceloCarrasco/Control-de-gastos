/**
 * Mis Cuentas — Google Apps Script
 * Guarda cuentas y movimientos en la Google Sheet a la que está vinculado este script.
 * Hojas: "Cuentas" y "Movimientos" (se crean solas la primera vez).
 * Comprobantes: carpeta "Mis Cuentas · Comprobantes" en tu Drive.
 */

var SHEET_ACCOUNTS = 'Cuentas';
var SHEET_MOVES = 'Movimientos';
var ACC_HEADERS = ['id', 'nombre', 'tipo', 'creada', 'incluir'];
var MOVE_HEADERS = ['id', 'fecha', 'cuentaId', 'cuenta', 'tipo', 'monto', 'categoria', 'nota', 'registrado', 'comprobante'];
var FOLDER_NAME = 'Mis Cuentas · Comprobantes';
var MAX_RECEIPT_BYTES = 10 * 1024 * 1024;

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
    sh.setFrozenRows(1);
    // Columnas de texto para que Sheets no convierta fechas ni ids.
    sh.getRange('A:B').setNumberFormat('@');
  }
  // Agrega encabezados nuevos a hojas creadas por versiones anteriores.
  var current = sh.getRange(1, 1, 1, headers.length).getValues()[0];
  if (current.join('|') !== headers.join('|')) {
    sh.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold');
  }
  return sh;
}

function rows_(sh, width) {
  var last = sh.getLastRow();
  if (last < 2) return [];
  return sh.getRange(2, 1, last - 1, width).getValues();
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
  lock.waitLock(15000);
  try {
    return fn();
  } finally {
    lock.releaseLock();
  }
}

function findRow_(sh, id) {
  var last = sh.getLastRow();
  if (last < 2) return -1;
  var ids = sh.getRange(2, 1, last - 1, 1).getValues();
  for (var i = 0; i < ids.length; i++) {
    if (String(ids[i][0]) === String(id)) return i + 2;
  }
  return -1;
}

// ---------- Comprobantes en Drive ----------

function folder_() {
  var props = PropertiesService.getScriptProperties();
  var id = props.getProperty('folderId');
  if (id) {
    try {
      var f = DriveApp.getFolderById(id);
      if (!f.isTrashed()) return f;
    } catch (e) { /* se creó de nuevo abajo */ }
  }
  var folder = DriveApp.createFolder(FOLDER_NAME);
  props.setProperty('folderId', folder.getId());
  return folder;
}

function saveReceipt_(receipt, label) {
  if (!receipt || !receipt.data) return '';
  var bytes = Utilities.base64Decode(receipt.data);
  if (bytes.length > MAX_RECEIPT_BYTES) throw new Error('El comprobante supera 10 MB.');
  var mime = /^(image\/(jpeg|png|gif|webp|heic|heif)|application\/pdf)$/.test(receipt.mime) ? receipt.mime : 'application/octet-stream';
  var ext = mime === 'application/pdf' ? '.pdf' : mime === 'image/png' ? '.png' : '.jpg';
  var name = String(label || 'comprobante').replace(/[\\\/:*?"<>|]/g, '-').slice(0, 80) + ext;
  return folder_().createFile(Utilities.newBlob(bytes, mime, name)).getId();
}

function trashFile_(id) {
  if (!id) return;
  try { DriveApp.getFileById(id).setTrashed(true); } catch (e) { /* ya no existe */ }
}

// ---------- API usada por la página ----------

function getData() {
  var accounts = rows_(sheet_(SHEET_ACCOUNTS, ACC_HEADERS), ACC_HEADERS.length).map(function (r) {
    return {
      id: String(r[0]),
      name: String(r[1]),
      include: !(r[4] === false || String(r[4]).toUpperCase() === 'FALSE' || r[4] === 'no')
    };
  });
  var moves = rows_(sheet_(SHEET_MOVES, MOVE_HEADERS), MOVE_HEADERS.length).map(function (r) {
    return {
      id: String(r[0]),
      date: fmtDate_(r[1]),
      accountId: String(r[2]),
      type: r[4] === 'menos' ? 'menos' : 'mas',
      amount: Math.round(Number(r[5]) || 0),
      category: String(r[6] || ''),
      note: String(r[7] || ''),
      receipt: String(r[9] || '')
    };
  });
  return { accounts: accounts, moves: moves };
}

function addAccount(name) {
  name = String(name || '').trim().slice(0, 40);
  if (!name) throw new Error('Escribe un nombre para la cuenta.');
  return withLock_(function () {
    sheet_(SHEET_ACCOUNTS, ACC_HEADERS).appendRow([newId_(), name, 'cuenta', new Date(), true]);
    return getData();
  });
}

function renameAccount(id, name) {
  name = String(name || '').trim().slice(0, 40);
  if (!name) throw new Error('Escribe un nombre para la cuenta.');
  return withLock_(function () {
    var sh = sheet_(SHEET_ACCOUNTS, ACC_HEADERS);
    var row = findRow_(sh, id);
    if (row < 0) throw new Error('La cuenta no existe.');
    sh.getRange(row, 2).setValue(name);
    // Actualiza el nombre que se muestra en la hoja de movimientos.
    var mv = sheet_(SHEET_MOVES, MOVE_HEADERS);
    var data = rows_(mv, MOVE_HEADERS.length);
    for (var i = 0; i < data.length; i++) {
      if (String(data[i][2]) === String(id)) mv.getRange(i + 2, 4).setValue(name);
    }
    return getData();
  });
}

function setInclude(id, include) {
  return withLock_(function () {
    var sh = sheet_(SHEET_ACCOUNTS, ACC_HEADERS);
    var row = findRow_(sh, id);
    if (row < 0) throw new Error('La cuenta no existe.');
    sh.getRange(row, 5).setValue(!!include);
    return getData();
  });
}

function deleteAccount(id) {
  return withLock_(function () {
    var acc = sheet_(SHEET_ACCOUNTS, ACC_HEADERS);
    var row = findRow_(acc, id);
    if (row > 0) acc.deleteRow(row);
    // Borra también sus movimientos (de abajo hacia arriba) y sus comprobantes.
    var mv = sheet_(SHEET_MOVES, MOVE_HEADERS);
    var data = rows_(mv, MOVE_HEADERS.length);
    for (var i = data.length - 1; i >= 0; i--) {
      if (String(data[i][2]) === String(id)) {
        trashFile_(String(data[i][9] || ''));
        mv.deleteRow(i + 2);
      }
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
    var accSh = sheet_(SHEET_ACCOUNTS, ACC_HEADERS);
    var accRow = findRow_(accSh, m.accountId);
    if (accRow < 0) throw new Error('La cuenta no existe.');
    var accName = accSh.getRange(accRow, 2).getValue();
    var type = m.type === 'menos' ? 'menos' : 'mas';
    var receiptId = saveReceipt_(m.receipt, date + ' ' + accName + ' ' + (type === 'mas' ? '+' : '-') + amount);
    sheet_(SHEET_MOVES, MOVE_HEADERS).appendRow([
      newId_(), date, String(m.accountId), accName, type, amount,
      String(m.category || '').trim().slice(0, 40),
      String(m.note || '').trim().slice(0, 120),
      new Date(), receiptId
    ]);
    return getData();
  });
}

function updateMove(id, m) {
  var amount = Math.round(Number(m && m.amount));
  if (!(amount > 0)) throw new Error('El monto debe ser mayor que cero.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(m.date)) throw new Error('La fecha no es válida.');
  return withLock_(function () {
    var mv = sheet_(SHEET_MOVES, MOVE_HEADERS);
    var row = findRow_(mv, id);
    if (row < 0) throw new Error('El movimiento no existe.');
    var accSh = sheet_(SHEET_ACCOUNTS, ACC_HEADERS);
    var accRow = findRow_(accSh, m.accountId);
    if (accRow < 0) throw new Error('La cuenta no existe.');
    var accName = accSh.getRange(accRow, 2).getValue();
    var type = m.type === 'menos' ? 'menos' : 'mas';
    mv.getRange(row, 2, 1, 7).setValues([[
      m.date, String(m.accountId), accName, type, amount,
      String(m.category || '').trim().slice(0, 40),
      String(m.note || '').trim().slice(0, 120)
    ]]);
    if (m.receipt && m.receipt.data) {
      var newId = saveReceipt_(m.receipt, m.date + ' ' + accName + ' ' + (type === 'mas' ? '+' : '-') + amount);
      trashFile_(String(mv.getRange(row, 10).getValue() || ''));
      mv.getRange(row, 10).setValue(newId);
    }
    return getData();
  });
}

function attachReceipt(moveId, receipt) {
  return withLock_(function () {
    var mv = sheet_(SHEET_MOVES, MOVE_HEADERS);
    var row = findRow_(mv, moveId);
    if (row < 0) throw new Error('El movimiento no existe.');
    var r = mv.getRange(row, 1, 1, MOVE_HEADERS.length).getValues()[0];
    var label = fmtDate_(r[1]) + ' ' + r[3] + ' ' + (r[4] === 'menos' ? '-' : '+') + r[5];
    var newId = saveReceipt_(receipt, label);
    trashFile_(String(r[9] || ''));
    mv.getRange(row, 10).setValue(newId);
    return getData();
  });
}

function deleteMove(id) {
  return withLock_(function () {
    var mv = sheet_(SHEET_MOVES, MOVE_HEADERS);
    var row = findRow_(mv, id);
    if (row > 0) {
      trashFile_(String(mv.getRange(row, 10).getValue() || ''));
      mv.deleteRow(row);
    }
    return getData();
  });
}
