/**
 * ============================================================================
 * ZANZIBAR ONLINE MARKET (ZOM) — Google Sheets & Google Drive Real-Time Backend
 * ============================================================================
 * Spreadsheet ID: 1i33eJ5ft2IVd7N5vG_DDZff3LsLvjvuN0C7bth3Zf6A
 *
 * HATUA ZA KUWEKA KWENYE GOOGLE APPS SCRIPT:
 * 1. Fungua Google Sheet yako:
 *    https://docs.google.com/spreadsheets/d/1i33eJ5ft2IVd7N5vG_DDZff3LsLvjvuN0C7bth3Zf6A/edit
 * 2. Juu bonyeza: Extensions -> Apps Script
 * 3. Futa code yote iliyopo kwenye Code.gs kisha weka (Paste) code hii yote.
 * 4. Bonyeza Save (Ctrl+S).
 * 5. Bonyeza Deploy -> New deployment -> Chagua "Web app".
 *    - Execute as: Me
 *    - Who has access: Anyone
 * 6. Bonyeza Deploy, kubali ruhusa (Authorize access), kisha nakili "Web app URL"
 *    inayoishia na "/exec".
 * 7. Weka URL hiyo ya /exec kwenye App (Admin -> Google Sheets DB) au nitumie hapa!
 * ============================================================================
 */

var SPREADSHEET_ID = '1i33eJ5ft2IVd7N5vG_DDZff3LsLvjvuN0C7bth3Zf6A';
var MEDIA_FOLDER_NAME = 'ZOM_Media_Files';
// Hiari: ukitaka neno la siri la ziada, liweke hapa na kwenye Admin ya ZOM
var SYNC_KEY = '';

var SHEET_SCHEMAS = {
  Users: ['id', 'role', 'username', 'fullName', 'phone', 'email', 'location', 'status', 'updatedAt', 'json'],
  Merchants: ['id', 'ownerId', 'businessName', 'businessType', 'location', 'lipaNumber', 'phone', 'status', 'featuredByAdmin', 'billingLocked', 'updatedAt', 'json'],
  Products: ['id', 'merchantId', 'ownerId', 'merchantName', 'name', 'category', 'priceTzs', 'active', 'featuredByAdmin', 'updatedAt', 'json'],
  Videos: ['id', 'merchantId', 'ownerId', 'productId', 'title', 'videoUrl', 'posterUrl', 'likesCount', 'boostedByAdmin', 'createdAt', 'json'],
  Orders: ['id', 'receiptNumber', 'customerId', 'customerName', 'merchantId', 'productName', 'totalTzs', 'paymentStatus', 'deliveryStatus', 'updatedAt', 'json'],
  Deliveries: ['id', 'deliveryCode', 'driverId', 'customerId', 'status', 'agreedFeeTzs', 'updatedAt', 'json'],
  PromoAds: ['id', 'title', 'kind', 'mediaUrl', 'active', 'createdAt', 'json'],
  Wallet: ['id', 'merchantId', 'ownerId', 'receiptNumber', 'amountTzs', 'profitTzs', 'createdAt', 'json'],
  Follows: ['id', 'followerId', 'merchantId', 'createdAt', 'json'],
  Rooms: ['id', 'type', 'title', 'createdAt', 'json'],
  Messages: ['id', 'roomId', 'senderId', 'senderName', 'mediaType', 'mediaUrl', 'createdAt', 'json'],
  Reports: ['id', 'merchantId', 'merchantName', 'reason', 'status', 'updatedAt', 'json'],
  Notifications: ['id', 'userId', 'channel', 'title', 'read', 'createdAt', 'json'],
  MediaFiles: ['id', 'fileName', 'mimeType', 'fileSize', 'driveFileId', 'viewUrl', 'downloadUrl', 'createdAt'],
  Meta: ['key', 'value', 'updatedAt'],
};

function getSpreadsheet_() {
  return SpreadsheetApp.openById(SPREADSHEET_ID);
}

function getOrCreateSheet_(ss, name) {
  var sheet = ss.getSheetByName(name);
  var headers = SHEET_SCHEMAS[name];
  if (!sheet) {
    sheet = ss.insertSheet(name);
    if (headers && headers.length > 0) {
      sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
      sheet.setFrozenRows(1);
      sheet.getRange(1, 1, 1, headers.length).setFontWeight('bold').setBackground('#072540').setFontColor('#FFFFFF');
    }
  } else if (sheet.getLastRow() === 0 && headers && headers.length > 0) {
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function getOrCreateMediaFolder_() {
  var folders = DriveApp.getFoldersByName(MEDIA_FOLDER_NAME);
  if (folders.hasNext()) {
    return folders.next();
  }
  var folder = DriveApp.createFolder(MEDIA_FOLDER_NAME);
  try {
    folder.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  } catch (err) {
    // Endelea hata kama ruhusa ya folder imezuiliwa na domain policy
  }
  return folder;
}

function jsonResponse_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function verifySyncKey_(incomingKey) {
  if (!SYNC_KEY) return true;
  return String(incomingKey || '') === String(SYNC_KEY);
}

function safeJsonString_(obj) {
  var str = JSON.stringify(obj);
  if (str.length > 48000) {
    // Epuka hitilafu ya kikomo cha herufi 50,000 kwa cell ya Google Sheets
    var clone = JSON.parse(str);
    if (clone && typeof clone === 'object') {
      Object.keys(clone).forEach(function (k) {
        if (typeof clone[k] === 'string' && clone[k].length > 20000) {
          clone[k] = clone[k].slice(0, 20000);
        }
      });
    }
    str = JSON.stringify(clone);
  }
  return str;
}

function itemToRow_(sheetName, item) {
  var headers = SHEET_SCHEMAS[sheetName];
  var row = [];
  for (var i = 0; i < headers.length; i++) {
    var col = headers[i];
    if (col === 'json') {
      row.push(safeJsonString_(item));
    } else if (col === 'id' && sheetName === 'Follows') {
      row.push(item.id || (String(item.followerId || '') + '__' + String(item.merchantId || '')));
    } else {
      var val = item[col];
      row.push(val === undefined || val === null ? '' : val);
    }
  }
  return row;
}

function readSheetObjects_(ss, sheetName) {
  var sheet = getOrCreateSheet_(ss, sheetName);
  var lastRow = sheet.getLastRow();
  var lastCol = sheet.getLastColumn();
  if (lastRow < 2 || lastCol < 1) return [];

  var values = sheet.getRange(1, 1, lastRow, lastCol).getValues();
  var headers = values[0];
  var jsonColIdx = headers.indexOf('json');
  var result = [];

  for (var r = 1; r < values.length; r++) {
    var row = values[r];
    var firstCell = String(row[0] || '').trim();
    if (!firstCell) continue;

    var obj = null;
    if (jsonColIdx >= 0 && row[jsonColIdx]) {
      try {
        obj = JSON.parse(String(row[jsonColIdx]));
      } catch (e) {
        obj = null;
      }
    }
    if (!obj || typeof obj !== 'object') {
      obj = {};
    }

    // Unganisha mabadiliko yoyote yaliyofanywa moja kwa moja kwenye seli za Google Sheet
    for (var c = 0; c < headers.length; c++) {
      var h = String(headers[c]);
      if (h === 'json' || !h) continue;
      var cellVal = row[c];
      if (cellVal !== '' && cellVal !== undefined && cellVal !== null) {
        if (cellVal instanceof Date) {
          obj[h] = cellVal.toISOString();
        } else if (h === 'priceTzs' || h === 'totalTzs' || h === 'agreedFeeTzs' || h === 'amountTzs' || h === 'profitTzs' || h === 'likesCount') {
          var num = Number(cellVal);
          if (!isNaN(num)) obj[h] = num;
        } else if (h === 'active' || h === 'featuredByAdmin' || h === 'billingLocked' || h === 'read') {
          if (typeof cellVal === 'boolean') obj[h] = cellVal;
          else if (String(cellVal).toLowerCase() === 'true') obj[h] = true;
          else if (String(cellVal).toLowerCase() === 'false') obj[h] = false;
        } else {
          obj[h] = cellVal;
        }
      }
    }
    result.push(obj);
  }
  return result;
}

function writeSheetCollection_(ss, sheetName, items) {
  var sheet = getOrCreateSheet_(ss, sheetName);
  var headers = SHEET_SCHEMAS[sheetName];
  var existingRows = sheet.getLastRow();

  if (existingRows > 1) {
    sheet.getRange(2, 1, existingRows - 1, Math.max(sheet.getLastColumn(), headers.length)).clearContent();
  }

  if (!items || items.length === 0) {
    return;
  }

  var rows = [];
  for (var i = 0; i < items.length; i++) {
    rows.push(itemToRow_(sheetName, items[i]));
  }
  sheet.getRange(2, 1, rows.length, headers.length).setValues(rows);
}

function readMetaMap_(ss) {
  var sheet = getOrCreateSheet_(ss, 'Meta');
  var lastRow = sheet.getLastRow();
  var map = {};
  if (lastRow < 2) return map;
  var values = sheet.getRange(2, 1, lastRow - 1, 3).getValues();
  for (var i = 0; i < values.length; i++) {
    var k = String(values[i][0] || '').trim();
    if (!k) continue;
    var raw = values[i][1];
    try {
      map[k] = raw ? JSON.parse(String(raw)) : null;
    } catch (e) {
      map[k] = raw;
    }
  }
  return map;
}

function writeMetaMap_(ss, mapObj) {
  var sheet = getOrCreateSheet_(ss, 'Meta');
  var lastRow = sheet.getLastRow();
  if (lastRow > 1) {
    sheet.getRange(2, 1, lastRow - 1, 3).clearContent();
  }
  var keys = Object.keys(mapObj);
  if (keys.length === 0) return;
  var now = new Date().toISOString();
  var rows = keys.map(function (k) {
    return [k, mapObj[k] === undefined ? '' : safeJsonString_(mapObj[k]), now];
  });
  sheet.getRange(2, 1, rows.length, 3).setValues(rows);
}

function pullAllData_() {
  var ss = getSpreadsheet_();
  var meta = readMetaMap_(ss);
  return {
    ok: true,
    spreadsheetId: SPREADSHEET_ID,
    updatedAt: meta.lastUpdatedAt || new Date().toISOString(),
    data: {
      users: readSheetObjects_(ss, 'Users'),
      merchants: readSheetObjects_(ss, 'Merchants'),
      products: readSheetObjects_(ss, 'Products'),
      videos: readSheetObjects_(ss, 'Videos'),
      orders: readSheetObjects_(ss, 'Orders'),
      deliveries: readSheetObjects_(ss, 'Deliveries'),
      promoAds: readSheetObjects_(ss, 'PromoAds'),
      walletEntries: readSheetObjects_(ss, 'Wallet'),
      follows: readSheetObjects_(ss, 'Follows'),
      rooms: readSheetObjects_(ss, 'Rooms'),
      messages: readSheetObjects_(ss, 'Messages'),
      reports: readSheetObjects_(ss, 'Reports'),
      notifications: readSheetObjects_(ss, 'Notifications'),
      liveSession: meta.liveSession || null,
      watchStats: meta.watchStats || {},
    },
  };
}

function pushAllData_(payload) {
  var ss = getSpreadsheet_();
  var store = payload.store || {};
  var now = new Date().toISOString();

  writeSheetCollection_(ss, 'Users', store.users || []);
  writeSheetCollection_(ss, 'Merchants', store.merchants || []);
  writeSheetCollection_(ss, 'Products', store.products || []);
  writeSheetCollection_(ss, 'Videos', store.videos || []);
  writeSheetCollection_(ss, 'Orders', store.orders || []);
  writeSheetCollection_(ss, 'Deliveries', store.deliveries || []);
  writeSheetCollection_(ss, 'PromoAds', store.promoAds || []);
  writeSheetCollection_(ss, 'Wallet', store.walletEntries || []);
  writeSheetCollection_(ss, 'Follows', store.follows || []);
  writeSheetCollection_(ss, 'Rooms', store.rooms || []);
  writeSheetCollection_(ss, 'Messages', store.messages || []);
  writeSheetCollection_(ss, 'Reports', store.reports || []);
  writeSheetCollection_(ss, 'Notifications', store.notifications || []);

  writeMetaMap_(ss, {
    liveSession: store.liveSession || null,
    watchStats: store.watchStats || {},
    lastUpdatedAt: now,
  });

  return { ok: true, syncedAt: now };
}

function saveMediaToDrive_(payload) {
  var ss = getSpreadsheet_();
  var folder = getOrCreateMediaFolder_();
  var fileName = String(payload.fileName || ('zom_' + Date.now()));
  var mimeType = String(payload.mimeType || 'application/octet-stream');
  var base64Data = String(payload.base64Data || '');
  if (base64Data.indexOf(',') !== -1) {
    base64Data = base64Data.split(',')[1];
  }

  var viewUrl = String(payload.localUrl || '');
  var downloadUrl = viewUrl;
  var driveFileId = '';
  var fileSize = Number(payload.fileSize || 0);

  if (base64Data && base64Data.length > 0) {
    var bytes = Utilities.base64Decode(base64Data);
    var blob = Utilities.newBlob(bytes, mimeType, fileName);
    var file = folder.createFile(blob);
    try {
      file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    } catch (e) {}
    driveFileId = file.getId();
    fileSize = file.getSize();
    if (mimeType.indexOf('image/') === 0) {
      viewUrl = 'https://lh3.googleusercontent.com/d/' + driveFileId;
    } else {
      viewUrl = 'https://drive.google.com/uc?export=download&id=' + driveFileId;
    }
    downloadUrl = 'https://drive.google.com/uc?export=download&id=' + driveFileId;
  }

  var sheet = getOrCreateSheet_(ss, 'MediaFiles');
  var id = 'med_' + Date.now();
  var now = new Date().toISOString();
  sheet.appendRow([id, fileName, mimeType, fileSize, driveFileId, viewUrl, downloadUrl, now]);

  return {
    ok: true,
    id: id,
    driveFileId: driveFileId,
    viewUrl: viewUrl,
    downloadUrl: downloadUrl,
  };
}

function setupInitialSheets_() {
  var ss = getSpreadsheet_();
  Object.keys(SHEET_SCHEMAS).forEach(function (name) {
    getOrCreateSheet_(ss, name);
  });
  return { ok: true, sheets: Object.keys(SHEET_SCHEMAS) };
}

function doGet(e) {
  try {
    var params = (e && e.parameter) || {};
    if (!verifySyncKey_(params.syncKey)) {
      return jsonResponse_({ ok: false, error: 'Unauthorized syncKey' });
    }
    var action = String(params.action || 'ping');
    if (action === 'pullAll') {
      return jsonResponse_(pullAllData_());
    }
    if (action === 'init') {
      return jsonResponse_(setupInitialSheets_());
    }
    return jsonResponse_({
      ok: true,
      service: 'Zanzibar Online Market (ZOM) Google Sheets API',
      spreadsheetId: SPREADSHEET_ID,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    return jsonResponse_({ ok: false, error: String(err && err.message ? err.message : err) });
  }
}

function doPost(e) {
  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    var raw = (e && e.postData && e.postData.contents) ? e.postData.contents : '{}';
    var payload = JSON.parse(raw);
    if (!verifySyncKey_(payload.syncKey)) {
      return jsonResponse_({ ok: false, error: 'Unauthorized syncKey' });
    }
    var action = String(payload.action || '');
    if (action === 'pushAll') {
      return jsonResponse_(pushAllData_(payload));
    }
    if (action === 'pullAll') {
      return jsonResponse_(pullAllData_());
    }
    if (action === 'uploadMedia') {
      return jsonResponse_(saveMediaToDrive_(payload));
    }
    if (action === 'init') {
      return jsonResponse_(setupInitialSheets_());
    }
    return jsonResponse_({ ok: false, error: 'Unknown action: ' + action });
  } catch (err) {
    return jsonResponse_({ ok: false, error: String(err && err.message ? err.message : err) });
  } finally {
    lock.releaseLock();
  }
}
