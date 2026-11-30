/**
 * Mis Cuentas — Google Apps Script
 * Guarda cuentas y movimientos en la Google Sheet a la que está vinculado este script.
 * Hojas: "Cuentas" y "Movimientos" (se crean solas la primera vez).
 * Comprobantes: carpeta "Mis Cuentas · Comprobantes" en tu Drive.
 * Recordatorios: hoja "Recordatorios" + evento en el Google Calendar de quien lo crea.
 *
 * Acceso: la app se ejecuta como la persona que la abre. Puede usarla quien tenga
 * permiso de edición sobre la hoja "Mis Cuentas" (compartir la hoja = dar acceso).
 */

var SHEET_ACCOUNTS = 'Cuentas';
var SHEET_MOVES = 'Movimientos';
var SHEET_REMINDERS = 'Recordatorios';
var ACC_HEADERS = ['id', 'nombre', 'tipo', 'creada', 'incluir'];
var MOVE_HEADERS = ['id', 'fecha', 'cuentaId', 'cuenta', 'tipo', 'monto', 'categoria', 'nota', 'registrado', 'comprobante', 'usuario'];
var REM_HEADERS = ['id', 'titulo', 'fecha', 'hora', 'repetir', 'cuentaId', 'monto', 'eventoId', 'estado', 'creadoPor'];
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

function me_() {
  return String(Session.getActiveUser().getEmail() || '').toLowerCase();
}

// Da acceso a la carpeta a todos los editores de la hoja (solo lo puede hacer el dueño de la carpeta).
function shareFolderWithEditors_(folder) {
  try {
    if (folder.getOwner().getEmail().toLowerCase() !== me_()) return;
    var have = {};
    folder.getEditors().forEach(function (u) { have[u.getEmail().toLowerCase()] = 1; });
    SpreadsheetApp.getActiveSpreadsheet().getEditors().forEach(function (u) {
      var e = u.getEmail().toLowerCase();
      if (e && !have[e] && e !== me_()) folder.addEditor(e);
    });
  } catch (e) { /* sin permiso para compartir: se omite */ }
}

function folder_() {
  var props = PropertiesService.getScriptProperties();
  var id = props.getProperty('folderId');
  if (id) {
    var f = null;
    try { f = DriveApp.getFolderById(id); } catch (e) {
      throw new Error('Tu cuenta aún no tiene acceso a la carpeta de comprobantes. Pide al dueño que abra la app una vez.');
    }
    if (!f.isTrashed()) { shareFolderWithEditors_(f); return f; }
  }
  var folder = DriveApp.createFolder(FOLDER_NAME);
  props.setProperty('folderId', folder.getId());
  shareFolderWithEditors_(folder);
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
      receipt: String(r[9] || ''),
      user: String(r[10] || '')
    };
  });
  var reminders = rows_(sheet_(SHEET_REMINDERS, REM_HEADERS), REM_HEADERS.length)
    .filter(function (r) { return r[8] !== 'hecho'; })
    .map(function (r) {
      return {
        id: String(r[0]), title: String(r[1]), date: fmtDate_(r[2]), time: fmtTime_(r[3]),
        repeat: String(r[4] || 'no'), accountId: String(r[5] || ''), amount: Math.round(Number(r[6]) || 0),
        user: String(r[9] || '')
      };
    });
  return { accounts: accounts, moves: moves, reminders: reminders, me: me_() };
}

// Al abrir la app: si la abre el dueño, mantiene la carpeta de comprobantes compartida con los editores.
function syncSharing() {
  var id = PropertiesService.getScriptProperties().getProperty('folderId');
  if (!id) return true;
  try { shareFolderWithEditors_(DriveApp.getFolderById(id)); } catch (e) { /* sin acceso */ }
  return true;
}

function fmtTime_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, Session.getScriptTimeZone(), 'HH:mm');
  var s = String(v || '');
  return /^\d{1,2}:\d{2}$/.test(s) ? s : '09:00';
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
      new Date(), receiptId, me_()
    ]);
    return getData();
  });
}

// ---------- Recordatorios (Google Calendar) ----------

function calendarEvent_(r, accName) {
  var p = r.date.split('-'), t = r.time.split(':');
  var start = new Date(+p[0], +p[1] - 1, +p[2], +t[0], +t[1]);
  var end = new Date(start.getTime() + 30 * 60 * 1000);
  var title = 'Mis Cuentas: ' + r.title;
  var desc = 'Recordatorio creado en Mis Cuentas.' +
    (accName ? '\nCuenta: ' + accName : '') +
    (r.amount ? '\nMonto: $' + Utilities.formatString('%d', r.amount).replace(/\B(?=(\d{3})+(?!\d))/g, '.') : '');
  var cal = CalendarApp.getDefaultCalendar();
  var ev;
  if (r.repeat === 'mensual' || r.repeat === 'semanal') {
    var rec = CalendarApp.newRecurrence();
    if (r.repeat === 'mensual') rec.addMonthlyRule(); else rec.addWeeklyRule();
    ev = cal.createEventSeries(title, start, end, rec, { description: desc });
  } else {
    ev = cal.createEvent(title, start, end, { description: desc });
  }
  ev.removeAllReminders();
  ev.addPopupReminder(24 * 60); // 1 día antes
  ev.addPopupReminder(10);      // 10 minutos antes
  return ev.getId();
}

function addReminder(r) {
  var title = String(r && r.title || '').trim().slice(0, 60);
  if (!title) throw new Error('Escribe qué quieres recordar.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(r.date)) throw new Error('Elige una fecha.');
  var time = /^\d{2}:\d{2}$/.test(r.time) ? r.time : '09:00';
  var repeat = ['no', 'semanal', 'mensual'].indexOf(r.repeat) >= 0 ? r.repeat : 'no';
  var amount = Math.max(0, Math.round(Number(r.amount) || 0));
  return withLock_(function () {
    var accName = '';
    if (r.accountId) {
      var accSh = sheet_(SHEET_ACCOUNTS, ACC_HEADERS);
      var row = findRow_(accSh, r.accountId);
      if (row > 0) accName = accSh.getRange(row, 2).getValue();
    }
    var clean = { title: title, date: r.date, time: time, repeat: repeat, amount: amount };
    var eventId = calendarEvent_(clean, accName);
    var sh = sheet_(SHEET_REMINDERS, REM_HEADERS);
    sh.getRange('C:D').setNumberFormat('@');
    sh.appendRow([newId_(), title, r.date, time, repeat, accName ? String(r.accountId) : '', amount, eventId, 'pendiente', me_()]);
    return getData();
  });
}

// Marca como hecho. Si se repite, pasa a la próxima fecha (el calendario ya tiene la serie).
function completeReminder(id) {
  return withLock_(function () {
    var sh = sheet_(SHEET_REMINDERS, REM_HEADERS);
    var row = findRow_(sh, id);
    if (row < 0) throw new Error('El recordatorio no existe.');
    var r = sh.getRange(row, 1, 1, REM_HEADERS.length).getValues()[0];
    var repeat = String(r[4]);
    if (repeat === 'mensual' || repeat === 'semanal') {
      var p = fmtDate_(r[2]).split('-');
      var d = new Date(+p[0], +p[1] - 1, +p[2], 12);
      if (repeat === 'mensual') {
        var day = d.getDate();
        d.setDate(1); d.setMonth(d.getMonth() + 1);
        var last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
        d.setDate(Math.min(day, last));
      } else {
        d.setDate(d.getDate() + 7);
      }
      sh.getRange(row, 3).setValue(Utilities.formatDate(d, Session.getScriptTimeZone(), 'yyyy-MM-dd'));
    } else {
      sh.getRange(row, 9).setValue('hecho');
    }
    return getData();
  });
}

function deleteReminder(id) {
  return withLock_(function () {
    var sh = sheet_(SHEET_REMINDERS, REM_HEADERS);
    var row = findRow_(sh, id);
    if (row < 0) return getData();
    var eventId = String(sh.getRange(row, 8).getValue() || '');
    if (eventId) {
      // Solo se puede borrar del calendario de quien lo creó.
      try { CalendarApp.getDefaultCalendar().getEventSeriesById(eventId).deleteEventSeries(); } catch (e) {
        try { CalendarApp.getDefaultCalendar().getEventById(eventId).deleteEvent(); } catch (e2) { /* no está en este calendario */ }
      }
    }
    sh.deleteRow(row);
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
